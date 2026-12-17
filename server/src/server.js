import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { router } from "./routes/index.js";
import { checkAll } from "./services/index.js";

const MONGO_URI = process.env.MONGO_URI ?? "mongodb://127.0.0.1:27017/devsentry";
const PORT = process.env.PORT ?? 5000;

// ---- Express setup (this used to be app.js) ----
export const app = express();
app.use(cors());                           // let the browser call this API
app.use(express.json({ limit: "100kb" })); // read JSON request bodies
app.use("/api", router);                   // every /api URL goes to the routes

// ---- Start everything (this used to be server.js) ----
// Skipped during tests, which use their own temporary database
if (process.env.NODE_ENV !== "test") {
  await mongoose.connect(MONGO_URI);       // 1. connect to the database

  setInterval(() => {                      // 2. re-check monitored URLs every minute
    checkAll().catch(console.error);
  }, 60 * 1000);

  app.listen(PORT, () => {                 // 3. start the server
    console.log(`Server running on port ${PORT}`);
  });
}