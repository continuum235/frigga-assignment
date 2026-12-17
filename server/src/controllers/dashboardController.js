import { Issue, Event, Alert, Monitor } from "../models/index.js";
import { getMyProjectIds } from "../utils.js";

export async function getDashboard(req, res) {
  const projectId = { $in: await getMyProjectIds(req.userId) };
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  // Run all six queries at the same time
  const [issues, alerts, monitors, events, open, daily] = await Promise.all([
    Issue.find({ projectId }).sort({ updatedAt: -1 }).limit(50), // latest issues
    Alert.find({ projectId }).sort({ createdAt: -1 }).limit(5),  // latest alerts
    Monitor.find({ owner: req.userId }),                         // monitored URLs
    Event.countDocuments({ projectId }),                         // total events
    Issue.countDocuments({ projectId, status: "open" }),         // open issues
    Event.aggregate([                                            // errors per day
      { $match: { projectId, createdAt: { $gt: sevenDaysAgo } } },
      { $group: { _id: { $dateToString: { format: "%m-%d", date: "$createdAt" } }, total: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);

  res.json({ issues, alerts, monitors, events, open, daily });
}
