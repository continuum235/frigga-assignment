import mongoose from "mongoose";

const { Schema, model } = mongoose;
const ObjectId = Schema.Types.ObjectId; // a reference to another document

// timestamps: true adds createdAt and updatedAt automatically
const options = { timestamps: true };

// A person who logs in
const userSchema = new Schema({
  email: { type: String, unique: true },
  password: String, // stored hashed, never as plain text
}, options);

// An app being monitored
const projectSchema = new Schema({
  owner: ObjectId, // which user owns it
  name: String,
  apiKey: { type: String, unique: true }, // the SDK sends this to identify the project
  githubRepo: String, // public repository in owner/name format
  ciStatus: { type: String, default: "unknown" },
  ciMessage: String,
  ciRunUrl: String,
  ciBranch: String,
  ciCommit: String,
  ciRunAt: Date,
  ciCheckedAt: Date,
}, options);

// One unique bug (many identical errors = one issue)
const issueSchema = new Schema({
  projectId: ObjectId,
  fingerprint: String, // ID made from the error's type, message and location
  type: String,
  message: String,
  count: { type: Number, default: 0 }, // how many times it has happened
  status: {
    type: String,
    enum: ["open", "resolved", "ignored"],
    default: "open",
  },
}, options);

// The same project can't have two issues with the same fingerprint
issueSchema.index({ projectId: 1, fingerprint: 1 }, { unique: true });

// One single occurrence of an error
const eventSchema = new Schema({
  projectId: ObjectId,
  issueId: ObjectId, // which issue it belongs to
  stack: String, // the stack trace
}, options);

// A spike warning (at most one per project per hour)
const alertSchema = new Schema({
  projectId: ObjectId,
  hour: Number,
  message: String,
}, options);

// A URL whose health is being checked
const monitorSchema = new Schema({
  owner: ObjectId,
  url: String,
  up: Boolean, // is it healthy?
  status: Number, // HTTP status code, such as 200
  ms: Number, // response time in milliseconds
}, options);

export const User = model("User", userSchema);
export const Project = model("Project", projectSchema);
export const Issue = model("Issue", issueSchema);
export const Event = model("Event", eventSchema);
export const Alert = model("Alert", alertSchema);
export const Monitor = model("Monitor", monitorSchema);