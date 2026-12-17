import mongoose from "mongoose";
import { Monitor } from "../models/index.js";
import { checkMonitor } from "../services/index.js";
import { text, fail } from "../utils.js";

export async function addMonitor(req, res) {
  const { url } = req.body ?? {};

  let endpoint;
  try {
    endpoint = new URL(url);
  } catch {
    return fail(res, 400, "Enter a valid http(s) URL");
  }
  if (!text(url) || !["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password) {
    return fail(res, 400, "Enter an http(s) URL");
  }

  const monitor = await Monitor.create({ owner: req.userId, url: endpoint.toString() });
  await checkMonitor(monitor); // check it right away
  res.status(201).json(await Monitor.findById(monitor._id));
}

// Remove a URL only if it belongs to the logged-in user.
export async function deleteMonitor(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return fail(res, 404, "Not found");
  }

  const monitor = await Monitor.findOneAndDelete({
    _id: req.params.id,
    owner: req.userId,
  });
  if (!monitor) return fail(res, 404, "Not found");
  res.json({ deleted: true });
}