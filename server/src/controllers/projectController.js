import crypto from "crypto";
import mongoose from "mongoose";
import { Alert, Event, Issue, Project } from "../models/index.js";
import { checkProject } from "../services/index.js";
import { text, fail } from "../utils.js";

// Accept only a normal public GitHub repository URL and store owner/repository.
function getPublicGitHubRepo(value) {
  if (!text(value)) return null;

  try {
    const url = new URL(value);
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.protocol !== "https:" || url.hostname !== "github.com" || parts.length !== 2) {
      return null;
    }

    const [owner, rawRepo] = parts;
    const repo = rawRepo.replace(/\.git$/, "");
    if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return null;
    if (owner === "." || owner === ".." || repo === "." || repo === "..") return null;
    return `${owner}/${repo}`;
  } catch {
    return null;
  }
}

export async function listProjects(req, res) {
  const projects = await Project.find({
    owner: req.userId,
    githubRepo: { $exists: true, $ne: "" },
  });
  res.json(projects);
}

export async function createProject(req, res) {
  if (!text(req.body?.name)) return fail(res, 400, "Name required");
  const githubRepo = getPublicGitHubRepo(req.body?.githubRepo);
  if (!githubRepo) return fail(res, 400, "Enter a public GitHub repository URL");

  const project = await Project.create({
    owner: req.userId,
    name: req.body.name,
    githubRepo,
    apiKey: crypto.randomBytes(16).toString("hex"), // random 32-character key
  });

  // Show the first CI result as soon as the user adds a repository.
  await checkProject(project);
  res.status(201).json(project);
}

// Let the user request an immediate check instead of waiting for the timer.
export async function checkProjectNow(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, "Not found");

  const project = await Project.findOne({
    _id: req.params.id,
    owner: req.userId,
    githubRepo: { $exists: true, $ne: "" },
  });
  if (!project) return fail(res, 404, "Not found");

  await checkProject(project);
  res.json(project);
}

// Delete a project only if it belongs to the logged-in user.
// Related issues, events and alerts are removed too.
export async function deleteProject(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return fail(res, 404, "Not found");
  }

  const project = await Project.findOne({
    _id: req.params.id,
    owner: req.userId,
  });
  if (!project) return fail(res, 404, "Not found");

  await Promise.all([
    Issue.deleteMany({ projectId: project._id }),
    Event.deleteMany({ projectId: project._id }),
    Alert.deleteMany({ projectId: project._id }),
  ]);
  await Project.deleteOne({ _id: project._id });
  res.json({ deleted: true });
}