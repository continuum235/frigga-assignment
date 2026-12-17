import jwt from "jsonwebtoken";
import { Project } from "./models/index.js";

// Secret used to sign login tokens. Required in production.
export const secret =
  process.env.JWT_SECRET ?? (process.env.NODE_ENV === "production" ? null : "dev-only");
if (!secret) throw new Error("Set JWT_SECRET");

// Is this a non-empty string?
export function text(value) {
  return typeof value === "string" && value.trim() !== "";
}

// Send an error response like { error: "message" }
export function fail(res, code, message) {
  return res.status(code).json({ error: message });
}

// Make a login token that is valid for 1 day
export function makeToken(user) {
  return { token: jwt.sign({ id: user.id }, secret, { expiresIn: "1d" }) };
}

// IDs of all projects owned by this user
export async function getMyProjectIds(userId) {
  const projects = await Project.find({ owner: userId });
  return projects.map((p) => p._id);
}