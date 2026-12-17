import { Router } from "express";
import { requireLogin } from "../middleware/auth.js";
import { register, login } from "../controllers/authController.js";
import { ingest } from "../controllers/eventController.js";
import { listProjects, createProject, deleteProject, checkProjectNow } from "../controllers/projectController.js";
import { getDashboard } from "../controllers/dashboardController.js";
import { getIssue, updateIssue, deleteIssue } from "../controllers/issueController.js";
import { addMonitor, deleteMonitor } from "../controllers/monitorController.js";

export const router = Router();

// Public routes (no login needed)
router.post("/register", register);
router.post("/login", login);
router.post("/events", ingest); // the SDK uses an API key instead of a login

// Everything below this line requires a logged-in user
router.use(requireLogin);

router.get("/projects", listProjects);
router.post("/projects", createProject);
router.post("/projects/:id/check", checkProjectNow);
router.delete("/projects/:id", deleteProject);
router.get("/dashboard", getDashboard);
router.get("/issues/:id", getIssue);
router.patch("/issues/:id", updateIssue);
router.delete("/issues/:id", deleteIssue);
router.post("/monitors", addMonitor);
router.delete("/monitors/:id", deleteMonitor);