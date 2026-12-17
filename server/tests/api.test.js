import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { app } from "../src/server.js";
import { Issue, Project, Alert, Monitor, Event } from "../src/models/index.js";
import { fingerprint, isSpike } from "../src/services/index.js";

let mongo;
let auth;
let apiKey;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Issue.init();
}, 120000);

beforeEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  auth = null;
  apiKey = null;
});

afterAll(async () => {
  vi.unstubAllGlobals();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  await mongo?.stop();
});

async function register(email = "test@example.com", password = "password123") {
  const response = await request(app)
    .post("/api/register")
    .send({ email, password });
  auth = { Authorization: `Bearer ${response.body.token}` };
  return response;
}

async function createProject(name = "Web App", {
  runs = [{
    name: "Build and test",
    status: "completed",
    conclusion: "success",
    html_url: "https://github.com/example/web-app/actions/runs/42",
    head_branch: "main",
    head_sha: "abcdef123456",
  }],
  status = 200,
  error,
} = {}) {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url) => {
    if (String(url).startsWith("https://api.github.com/")) {
      if (error) throw error;
      return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => ({ workflow_runs: runs }),
      };
    }
    return { status: 200 };
  }));

  const response = await request(app)
    .post("/api/projects")
    .set(auth)
    .send({
      name,
      githubRepo: "https://github.com/example/web-app",
    });
  apiKey = response.body.apiKey;
  return response;
}

describe("authentication", () => {
  it("validates registration input", async () => {
    const response = await request(app)
      .post("/api/register")
      .send({ email: "", password: "short" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Email and a password of 8+ characters required");
  });

  it("registers a user and logs in with the password", async () => {
    const registered = await register();
    expect(registered.status).toBe(201);
    expect(registered.body.token).toBeTruthy();

    const duplicate = await register();
    expect(duplicate.status).toBe(409);

    const loggedIn = await request(app)
      .post("/api/login")
      .send({ email: "test@example.com", password: "password123" });
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.body.token).toBeTruthy();

    const wrongPassword = await request(app)
      .post("/api/login")
      .send({ email: "test@example.com", password: "not-the-password" });
    expect(wrongPassword.status).toBe(401);
  });

  it("rejects protected routes without a login token", async () => {
    const response = await request(app).get("/api/dashboard");
    expect(response.status).toBe(401);
    expect(response.body.error).toBe("Please log in");
  });
});

describe("projects", () => {
  it("creates and lists only projects owned by the logged-in user", async () => {
    await register();
    const created = await createProject();

    expect(created.status).toBe(201);
    expect(created.body.name).toBe("Web App");
    expect(created.body.apiKey).toMatch(/^[a-f0-9]{32}$/);

    const list = await request(app).get("/api/projects").set(auth);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
  });

  it("rejects a project with no name", async () => {
    await register();
    const response = await request(app)
      .post("/api/projects")
      .set(auth)
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Name required");
  });

  it("requires a public GitHub repository", async () => {
    await register();
    const response = await request(app)
      .post("/api/projects")
      .set(auth)
      .send({
        name: "Invalid",
        githubRepo: "https://gitlab.com/example/app",
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Enter a public GitHub repository URL");
  });

  it("deletes a project and all of its related data", async () => {
    await register();
    await createProject();
    const project = await Project.findOne({ apiKey });

    await Issue.create({
      projectId: project._id,
      fingerprint: "delete-test",
      type: "Error",
      message: "Delete me",
    });
    const response = await request(app)
      .delete(`/api/projects/${project._id}`)
      .set(auth);

    expect(response.status).toBe(200);
    expect(response.body.deleted).toBe(true);
    expect(await Project.findById(project._id)).toBeNull();
    expect(await Issue.countDocuments({ projectId: project._id })).toBe(0);
  });
});

describe("CI/CD checks", () => {
  it("checks GitHub Actions when a repository is added", async () => {
    await register();
    const projectResponse = await createProject("Storefront");
    expect(projectResponse.status).toBe(201);
    expect(projectResponse.body.githubRepo).toBe("example/web-app");
    expect(projectResponse.body.ciStatus).toBe("success");
    expect(projectResponse.body.ciMessage).toBe("Build and test");
    expect(projectResponse.body.ciBranch).toBe("main");
  });

  it("lets the owner check a software project again", async () => {
    await register();
    const created = await createProject();
    const response = await request(app)
      .post(`/api/projects/${created.body._id}/check`)
      .set(auth);

    expect(response.status).toBe(200);
    expect(response.body.ciStatus).toBe("success");
  });

  it("shows when GitHub is unavailable", async () => {
    await register();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url) => (
      String(url).startsWith("https://api.github.com/")
        ? { ok: false, status: 404 }
        : { status: 503 }
    )));

    const response = await request(app)
      .post("/api/projects")
      .set(auth)
      .send({
        name: "Unavailable app",
        githubRepo: "https://github.com/example/missing",
      });

    expect(response.status).toBe(201);
    expect(response.body.ciStatus).toBe("unavailable");
  });

  it("reports an empty workflow history as unknown", async () => {
    await register();
    const response = await createProject("No runs yet", { runs: [] });

    expect(response.status).toBe(201);
    expect(response.body.ciStatus).toBe("unknown");
    expect(response.body.ciMessage).toBe("No GitHub Actions runs found");
  });

  it("reports a GitHub request timeout without failing project creation", async () => {
    await register();
    const timeout = Object.assign(new Error("request timed out"), { name: "TimeoutError" });
    const response = await createProject("Slow repository", { error: timeout });

    expect(response.status).toBe(201);
    expect(response.body.ciStatus).toBe("unavailable");
    expect(response.body.ciMessage).toBe("GitHub check timed out");
  });

  it("does not allow another user to list, check, or delete a repository", async () => {
    await register();
    const ownerAuth = auth;
    const created = await createProject("Private to owner");

    await register("other@example.com");
    const otherAuth = auth;
    const projectId = created.body._id;

    const list = await request(app).get("/api/projects").set(otherAuth);
    const check = await request(app).post(`/api/projects/${projectId}/check`).set(otherAuth);
    const remove = await request(app).delete(`/api/projects/${projectId}`).set(otherAuth);

    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(0);
    expect(check.status).toBe(404);
    expect(remove.status).toBe(404);
    expect(await Project.findById(projectId)).not.toBeNull();

    const ownerList = await request(app).get("/api/projects").set(ownerAuth);
    expect(ownerList.body).toHaveLength(1);
  });
});

describe("events and issues", () => {
  it("rejects missing data and an invalid API key", async () => {
    const missing = await request(app).post("/api/events").send({});
    expect(missing.status).toBe(400);

    const invalid = await request(app)
      .post("/api/events")
      .send({ apiKey: "wrong", message: "boom" });
    expect(invalid.status).toBe(401);
  });

  it("groups duplicate errors and reopens a resolved issue", async () => {
    await register();
    await createProject();

    const first = await request(app).post("/api/events").send({
      apiKey,
      type: "TypeError",
      message: "Cannot read value",
      stack: "Error\n    at checkout (app.js:10:4)",
    });
    expect(first.status).toBe(201);

    const duplicate = await request(app).post("/api/events").send({
      apiKey,
      type: "TypeError",
      message: "Cannot read value",
      stack: "Error\n    at checkout (app.js:10:4)",
    });
    expect(duplicate.body.issueId).toBe(first.body.issueId);

    await request(app)
      .patch(`/api/issues/${first.body.issueId}`)
      .set(auth)
      .send({ status: "resolved" });

    await request(app).post("/api/events").send({
      apiKey,
      type: "TypeError",
      message: "Cannot read value",
      stack: "Error\n    at checkout (app.js:10:4)",
    });

    const detail = await request(app)
      .get(`/api/issues/${first.body.issueId}`)
      .set(auth);
    expect(detail.status).toBe(200);
    expect(detail.body.issue.count).toBe(3);
    expect(detail.body.issue.status).toBe("open");
  });

  it("rejects invalid issue status and invalid issue IDs", async () => {
    await register();
    await createProject();

    const badStatus = await request(app)
      .patch("/api/issues/not-an-object-id")
      .set(auth)
      .send({ status: "resolved" });
    expect(badStatus.status).toBe(404);

    const project = await Project.findOne({ apiKey });
    const issue = await Issue.create({
      projectId: project._id,
      fingerprint: "test-fingerprint",
      type: "Error",
      message: "Test",
    });

    const badValue = await request(app)
      .patch(`/api/issues/${issue._id}`)
      .set(auth)
      .send({ status: "unknown" });
    expect(badValue.status).toBe(400);
  });

  it("deletes an issue and its events", async () => {
    await register();
    await createProject();
    const project = await Project.findOne({ apiKey });
    const issue = await Issue.create({
      projectId: project._id,
      fingerprint: "delete-issue-test",
      type: "Error",
      message: "Delete this issue",
    });
    await Event.create({
      projectId: project._id,
      issueId: issue._id,
      stack: "Error\n    at test.js:1:1",
    });

    const response = await request(app)
      .delete(`/api/issues/${issue._id}`)
      .set(auth);

    expect(response.status).toBe(200);
    expect(response.body.deleted).toBe(true);
    expect(await Issue.findById(issue._id)).toBeNull();
    expect(await Event.countDocuments({ issueId: issue._id })).toBe(0);
  });

  it("prevents another user from reading, updating, or deleting an issue", async () => {
    await register();
    const ownerAuth = auth;
    await createProject();

    const event = await request(app).post("/api/events").send({
      apiKey,
      type: "Error",
      message: "Owner-only issue",
    });
    const issueId = event.body.issueId;

    await register("other@example.com");
    const otherAuth = auth;
    const detail = await request(app).get(`/api/issues/${issueId}`).set(otherAuth);
    const update = await request(app)
      .patch(`/api/issues/${issueId}`)
      .set(otherAuth)
      .send({ status: "resolved" });
    const remove = await request(app).delete(`/api/issues/${issueId}`).set(otherAuth);

    expect(detail.status).toBe(404);
    expect(update.status).toBe(404);
    expect(remove.status).toBe(404);
    expect((await request(app).get(`/api/issues/${issueId}`).set(ownerAuth)).status).toBe(200);
  });

  it("returns dashboard totals and daily event counts", async () => {
    await register();
    await createProject();

    await request(app).post("/api/events").send({
      apiKey,
      type: "Error",
      message: "Dashboard test",
    });

    const response = await request(app).get("/api/dashboard").set(auth);
    expect(response.status).toBe(200);
    expect(response.body.events).toBe(1);
    expect(response.body.open).toBe(1);
    expect(response.body.issues).toHaveLength(1);
  });
});

describe("monitors", () => {
  it("creates and immediately checks a valid URL", async () => {
    await register();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      status: 204,
    }));

    const response = await request(app)
      .post("/api/monitors")
      .set(auth)
      .send({ url: "https://example.com" });

    expect(response.status).toBe(201);
    expect(response.body.up).toBe(true);
    expect(response.body.status).toBe(204);
  });

  it("marks a non-success HTTP response as unhealthy", async () => {
    await register();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      status: 503,
    }));

    const response = await request(app)
      .post("/api/monitors")
      .set(auth)
      .send({ url: "https://example.com/health" });

    expect(response.status).toBe(201);
    expect(response.body.up).toBe(false);
    expect(response.body.status).toBe(503);
  });

  it("marks a network failure as down and keeps the monitor", async () => {
    await register();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network unavailable")));

    const response = await request(app)
      .post("/api/monitors")
      .set(auth)
      .send({ url: "https://unreachable.example/health" });

    expect(response.status).toBe(201);
    expect(response.body.up).toBe(false);
    expect(response.body.status).toBe(0);
  });

  it("rejects invalid monitor URLs", async () => {
    await register();
    const response = await request(app)
      .post("/api/monitors")
      .set(auth)
      .send({ url: "ftp://example.com" });

    expect(response.status).toBe(400);
  });

  it("prevents another user from deleting a monitor", async () => {
    await register();
    const ownerAuth = auth;
    const monitor = await Monitor.create({
      owner: (await mongoose.model("User").findOne())._id,
      url: "https://example.com",
    });

    await register("other@example.com");
    const response = await request(app)
      .delete(`/api/monitors/${monitor._id}`)
      .set(auth);

    expect(response.status).toBe(404);
    expect(await Monitor.findById(monitor._id)).not.toBeNull();

    const ownerResponse = await request(app)
      .delete(`/api/monitors/${monitor._id}`)
      .set(ownerAuth);
    expect(ownerResponse.status).toBe(200);
    expect(await Monitor.findById(monitor._id)).toBeNull();
  });
});

describe("service helpers", () => {
  it("creates stable fingerprints and identifies spikes", () => {
    const first = fingerprint({
      type: "Error",
      message: "boom",
      stack: "Error\n    at run (app.js:1:1)",
    });
    const second = fingerprint({
      type: "Error",
      message: "boom",
      stack: "Error\n    at run (app.js:1:1)",
    });
    expect(first).toBe(second);
    expect(isSpike(31, 10)).toBe(true);
    expect(isSpike(9, 0)).toBe(false);
  });
});
