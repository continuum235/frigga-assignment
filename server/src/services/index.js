import crypto from "crypto";
import { Event, Alert, Monitor, Project } from "../models/index.js";

// 1. FINGERPRINT: turns an error into a short ID.
// Same error at the same place = same ID, so repeats are grouped into one issue.
export function fingerprint({ type, message, stack }) {
  const stackLines = String(stack).split("\n");
  const location = stackLines[1] ?? ""; // line 2 of the stack = where it happened

  const text = type + "|" + message + "|" + location;
  return crypto.createHash("sha256").update(text).digest("hex");
}

// 2. SPIKE RULE: is this hour much worse than the last one?
// Needs at least 10 errors AND more than 3x last hour's count.
export function isSpike(current, previous) {
  return current >= 10 && current > 3 * previous;
}

// 3. CHECK FOR A SPIKE: runs every time a new error arrives.
export async function checkSpike(projectId) {
  const ONE_HOUR = 60 * 60 * 1000; // in milliseconds
  const now = Date.now();

  // Errors in the last hour
  const current = await Event.countDocuments({
    projectId,
    createdAt: { $gt: new Date(now - ONE_HOUR), $lte: new Date(now) },
  });

  // Errors in the hour before that
  const previous = await Event.countDocuments({
    projectId,
    createdAt: { $gt: new Date(now - 2 * ONE_HOUR), $lte: new Date(now - ONE_HOUR) },
  });

  if (!isSpike(current, previous)) return; // normal, nothing to do

  // Save one alert per project per hour (upsert = create only if missing)
  const hour = Math.floor(now / ONE_HOUR);
  await Alert.updateOne(
    { projectId, hour },
    { $setOnInsert: { message: `Error spike: ${current} errors in the last hour` } },
    { upsert: true }
  );
}

// 4. CHECK ONE URL: visit it and record whether it is healthy.
export async function checkMonitor(monitor) {
  const startTime = Date.now();
  let status = 0; // 0 means no response

  try {
    const response = await fetch(monitor.url, {
      signal: AbortSignal.timeout(5000), // give up after 5 seconds
      redirect: "manual",                // don't follow redirects
    });
    status = response.status; // e.g. 200, 404, 500
  } catch (err) {
    // timed out or unreachable: status stays 0
  }

  await Monitor.updateOne(
    { _id: monitor._id },
    {
      status: status,
      up: status >= 200 && status < 400, // 200-399 counts as healthy
      ms: Date.now() - startTime,        // how long it took
    }
  );
}

// Ask GitHub for the newest workflow run in this public repository.
async function checkGitHub(repo) {
  const result = {
    ciStatus: "unavailable",
    ciMessage: "Could not read GitHub Actions",
    ciRunUrl: "",
    ciBranch: "",
    ciCommit: "",
    ciRunAt: null,
  };
  try {
    const response = await fetch(
      `https://api.github.com/repos/${repo}/actions/runs?per_page=1`,
      {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Software-Project-Monitoring-System",
      },
      signal: AbortSignal.timeout(5000),
      },
    );

    if (response.ok) {
      const data = await response.json();
      const latestRun = data?.workflow_runs?.[0];
      if (latestRun) {
        result.ciStatus = latestRun.status === "completed"
          ? latestRun.conclusion === "success" ? "success"
            : latestRun.conclusion === "cancelled" ? "cancelled" : "failure"
          : "in_progress";
        result.ciMessage = latestRun.name || "Latest workflow run";
        result.ciRunUrl = latestRun.html_url || "";
        result.ciBranch = latestRun.head_branch || "";
        result.ciCommit = latestRun.head_sha?.slice(0, 7) || "";
        result.ciRunAt = latestRun.updated_at || latestRun.created_at || null;
      } else {
        result.ciStatus = "unknown";
        result.ciMessage = "No GitHub Actions runs found";
      }
    } else {
      result.ciMessage = `GitHub returned HTTP ${response.status}`;
    }
  } catch (error) {
    result.ciMessage = error.name === "TimeoutError"
      ? "GitHub check timed out"
      : "Could not connect to GitHub";
  }
  return result;
}

// Save the latest CI/CD result for this software project.
export async function checkProject(project) {
  const checkedAt = new Date();
  Object.assign(project, await checkGitHub(project.githubRepo), { ciCheckedAt: checkedAt });
  await project.save();
}

// Check GitHub repositories and standalone API health monitors every minute.
export async function checkAll() {
  const [monitors, projects] = await Promise.all([
    Monitor.find(),
    Project.find({ githubRepo: { $exists: true, $ne: "" } }),
  ]);
  await Promise.all([
    ...monitors.map(checkMonitor),
    ...projects.map(checkProject),
  ]);
}