import { useEffect, useState } from "react";
import { api } from "./api.js";

// Keep repository checks and API endpoint checks in separate dashboard sections.
export default function Dashboard({ logout }) {
  const [projects, setProjects] = useState([]);
  const [monitors, setMonitors] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  // Load both lists from their existing backend APIs.
  async function loadData() {
    try {
      const [projectList, dashboard] = await Promise.all([
        api("/projects"),
        api("/dashboard"),
      ]);
      setProjects(projectList);
      setMonitors(dashboard.monitors);
      setMessage("");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 10000);
    return () => clearInterval(timer);
  }, []);

  // Show request errors at the top of the dashboard.
  function runAction(action) {
    action().catch((error) => setMessage(error.message));
  }

  function addRepository(event) {
    event.preventDefault();
    const form = event.currentTarget;
    runAction(async () => {
      await api("/projects", "POST", {
        name: form.elements.name.value,
        githubRepo: form.elements.githubRepo.value,
      });
      form.reset();
      await loadData();
    });
  }

  function addApiMonitor(event) {
    event.preventDefault();
    const form = event.currentTarget;
    runAction(async () => {
      await api("/monitors", "POST", { url: form.elements.url.value });
      form.reset();
      await loadData();
    });
  }

  function checkRepository(projectId) {
    runAction(async () => {
      await api(`/projects/${projectId}/check`, "POST");
      await loadData();
    });
  }

  function deleteRepository(projectId) {
    if (!window.confirm("Stop monitoring this repository?")) return;
    runAction(async () => {
      await api(`/projects/${projectId}`, "DELETE");
      await loadData();
    });
  }

  function deleteApiMonitor(monitorId) {
    if (!window.confirm("Stop monitoring this API endpoint?")) return;
    runAction(async () => {
      await api(`/monitors/${monitorId}`, "DELETE");
      await loadData();
    });
  }

  if (loading) {
    return (
      <main className="app-shell">
        <p>Loading monitoring dashboard...</p>
        <button className="button secondary" onClick={logout}>Log out</button>
      </main>
    );
  }

  const ciPassing = projects.filter((project) => project.ciStatus === "success").length;
  const apiHealthy = monitors.filter((monitor) => monitor.up).length;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <span className="brand-mark">MS</span>
          <span className="brand-name">Software Project Monitoring System</span>
        </div>
        <button className="button secondary" onClick={logout}>Log out</button>
      </header>

      {message && <div className="notice error" role="alert">{message}</div>}

      <section className="stats" aria-label="Monitoring summary">
        <article className="stat-card">
          <span>GitHub repositories</span>
          <strong>{projects.length}</strong>
        </article>
        <article className="stat-card">
          <span>CI passing</span>
          <strong>{ciPassing}/{projects.length}</strong>
        </article>
        <article className="stat-card">
          <span>APIs healthy</span>
          <strong>{apiHealthy}/{monitors.length}</strong>
        </article>
      </section>

      <section className="section">
        <div className="section-heading">
          <div>
            <h2>CI/CD checks</h2>
            <p className="empty">Track the latest GitHub Actions result for a public repository.</p>
          </div>
          <span className="muted">Checks every minute</span>
        </div>

        <form className="monitor-form ci-form" onSubmit={addRepository}>
          <input name="name" placeholder="Software name" aria-label="Software name" required />
          <input
            name="githubRepo"
            type="url"
            placeholder="https://github.com/owner/repository"
            aria-label="Public GitHub repository URL"
            required
          />
          <button className="button" type="submit">Add repository</button>
        </form>

        {projects.length === 0 ? (
          <p className="empty section-empty">No repositories are being checked.</p>
        ) : (
          <div className="monitor-list">
            {projects.map((project) => (
              <article className="monitor-row" key={project._id}>
                <div className="monitor-info">
                  <strong>{project.name}</strong>
                  <a href={`https://github.com/${project.githubRepo}`} target="_blank" rel="noreferrer">
                    github.com/{project.githubRepo}
                  </a>
                  <span className="muted">{project.ciMessage || "Waiting for a workflow run"}</span>
                  {project.ciBranch && (
                    <span className="muted">
                      {project.ciBranch}{project.ciCommit ? ` · ${project.ciCommit}` : ""}
                    </span>
                  )}
                  <span className="muted">Latest run: {formatDate(project.ciRunAt)}</span>
                  <span className="muted">Checked: {formatDate(project.ciCheckedAt)}</span>
                </div>
                <div className="monitor-controls">
                  <span className={`status ${project.ciStatus || "unknown"}`}>
                    {formatStatus(project.ciStatus)}
                  </span>
                  {project.ciRunUrl && (
                    <a href={project.ciRunUrl} target="_blank" rel="noreferrer">View run</a>
                  )}
                  <button className="button small secondary" onClick={() => checkRepository(project._id)}>
                    Check now
                  </button>
                  <button className="button small ghost danger" onClick={() => deleteRepository(project._id)}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-heading">
          <div>
            <h2>API health checks</h2>
            <p className="empty">Check a deployed HTTP or HTTPS API endpoint separately.</p>
          </div>
          <span className="muted">Checks every minute</span>
        </div>

        <form className="monitor-form api-form" onSubmit={addApiMonitor}>
          <input
            name="url"
            type="url"
            placeholder="https://api.example.com/health"
            aria-label="API health endpoint URL"
            required
          />
          <button className="button" type="submit">Add API endpoint</button>
        </form>

        {monitors.length === 0 ? (
          <p className="empty section-empty">No API endpoints are being checked.</p>
        ) : (
          <div className="monitor-list">
            {monitors.map((monitor) => (
              <article className="monitor-row" key={monitor._id}>
                <div className="monitor-info">
                  <strong>{monitor.url}</strong>
                  <span className="muted">
                    HTTP {monitor.status || "No response"} · {monitor.ms} ms
                  </span>
                </div>
                <div className="monitor-controls">
                  <span className={`status ${monitor.up ? "success" : "failure"}`}>
                    {monitor.up ? "Healthy" : "Down"}
                  </span>
                  <button className="button small ghost danger" onClick={() => deleteApiMonitor(monitor._id)}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function formatStatus(status) {
  if (!status || status === "unknown") return "Waiting";
  if (status === "in_progress") return "Running";
  if (status === "unavailable") return "Unavailable";
  return status[0].toUpperCase() + status.slice(1);
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : "Not checked";
}
