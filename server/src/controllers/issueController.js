import mongoose from "mongoose";
import { Issue, Event } from "../models/index.js";
import { fail, getMyProjectIds } from "../utils.js";

// Find the issue from the URL, but only if it belongs to the logged-in user
async function findMyIssue(req) {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  const projectIds = await getMyProjectIds(req.userId);
  return Issue.findOne({ _id: req.params.id, projectId: { $in: projectIds } });
}

export async function getIssue(req, res) {
  const issue = await findMyIssue(req);
  if (!issue) return fail(res, 404, "Not found");

  const events = await Event.find({ issueId: issue._id }).sort({ createdAt: -1 }).limit(5);
  res.json({ issue, events });
}

export async function updateIssue(req, res) {
  const issue = await findMyIssue(req);
  if (!issue) return fail(res, 404, "Not found");

  const allowed = ["open", "resolved", "ignored"];
  if (!allowed.includes(req.body?.status)) return fail(res, 400, "Bad status");

  issue.status = req.body.status;
  res.json(await issue.save());
}

// Delete an issue and its saved events.
export async function deleteIssue(req, res) {
  const issue = await findMyIssue(req);
  if (!issue) return fail(res, 404, "Not found");

  await Event.deleteMany({ issueId: issue._id });
  await Issue.deleteOne({ _id: issue._id });
  res.json({ deleted: true });
}