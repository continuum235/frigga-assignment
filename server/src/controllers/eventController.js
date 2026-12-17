import { Project, Issue, Event } from "../models/index.js";
import { fingerprint, checkSpike } from "../services/index.js";
import { text, fail } from "../utils.js";

// Called by the SDK whenever an error happens in the monitored app
export async function ingest(req, res) {
  const { apiKey, type = "Error", message, stack = "" } = req.body ?? {};

  if (!text(apiKey) || !text(message)) {
    return fail(res, 400, "Invalid event");
  }

  // 1. Which project sent this?
  const project = await Project.findOne({ apiKey });
  if (!project) return fail(res, 401, "Bad API key");

  // 2. Find the issue for this error, or create it. Add 1 to its count.
  const issue = await Issue.findOneAndUpdate(
    { projectId: project._id, fingerprint: fingerprint({ type, message, stack }) },
    { $inc: { count: 1 }, $setOnInsert: { type, message } },
    { upsert: true, returnDocument: "after" }
  );

  // 3. If it was resolved but happened again, reopen it
  await Issue.updateOne({ _id: issue._id, status: "resolved" }, { status: "open" });

  // 4. Save this single occurrence
  await Event.create({ projectId: project._id, issueId: issue._id, stack });

  // 5. Check whether errors are spiking
  await checkSpike(project._id);

  res.status(201).json({ issueId: issue._id });
}