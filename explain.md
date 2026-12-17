# Codebase Explanation

This document explains how the Software Project Monitoring System is organized, how its main requests move through the application, and what the required backend test changes cover.

## What the application does

The application has two independent monitoring features:

1. **CI/CD checks** read the latest GitHub Actions run for a public GitHub repository. The system reports the result; it does not start workflows, build code, or deploy the repository.
2. **API health checks** request a user-provided HTTP or HTTPS endpoint and record its status code and response time.

Users register and log in before managing repositories or API monitors. Each user's project and monitor records are scoped to that account.

## Project structure

```text
client/
  src/
    App.jsx             Registration, login, and session handling
    Dashboard.jsx       CI/CD and API health-check sections
    api.js              Shared browser-to-server request helper
    main.jsx            React application entry point
    App.css             Dashboard and authentication styles
    index.css           Global styles
  .env.example          Frontend API URL example
  package.json          Vite development, build, and lint commands

server/
  src/
    server.js           Express app and production server startup
    routes/index.js     HTTP route definitions and login protection
    middleware/auth.js  JWT authentication middleware
    utils.js            Shared validation, response, and ownership helpers
    models/index.js     MongoDB schemas and models
    controllers/        Route request handlers
    services/index.js   Monitoring and event-processing logic
  tests/api.test.js     Backend API and service tests
  .env.example          Backend configuration example
  package.json          Server and test commands

README.md               Setup and user-facing project guide
explain.md              Code and test walkthrough
.gitignore              Local secrets and generated files to exclude
```

## Frontend flow

### Startup and login

`client/src/main.jsx` mounts the React app into the page. `App.jsx` checks browser `localStorage` for a JWT token:

- With a token, it renders the dashboard.
- Without a token, it displays the login and registration form.
- The form submits to `/api/login` or `/api/register`, stores a successful token, and displays request errors.
- Logging out removes the token from `localStorage`.

### API helper

`client/src/api.js` is the shared HTTP helper. It prefixes requests with `VITE_API_URL` (or `http://localhost:5000`), adds the saved bearer token, serializes request bodies as JSON, and throws an error when the server returns a failure response.

### Dashboard

`Dashboard.jsx` loads the user's projects and dashboard data. It refreshes the displayed data every ten seconds and provides separate forms and lists for:

- GitHub repositories, including latest workflow status, branch, run link, and manual recheck.
- API endpoints, including healthy/down status, HTTP status code, and response time.

Repository and endpoint deletion ask for confirmation before sending a delete request. Server errors are shown in the dashboard. The dashboard refresh interval controls how often the browser fetches display data; the server's own scheduled checks run once per minute.

## Backend flow

### Express application and startup

`server/src/server.js` creates and exports the Express app, enables CORS and JSON request parsing, and mounts the API router at `/api`. Outside test mode it connects to MongoDB, schedules `checkAll()` once per minute, and listens on the configured port.

The tests import the exported app without starting a separate listening server. They connect Mongoose to their own temporary MongoDB instance.

### Routes and authentication

`server/src/routes/index.js` defines the HTTP endpoints. Registration, login, and event ingestion are public routes. The router applies `requireLogin` to all routes below that point.

`server/src/middleware/auth.js` verifies the `Authorization: Bearer <token>` header and places the verified user ID on the request. Invalid or missing tokens receive HTTP 401.

`server/src/utils.js` contains shared helpers:

- `text` checks for non-empty string input.
- `fail` produces a consistent `{ error: "..." }` response.
- `makeToken` creates a one-day JWT.
- `getMyProjectIds` returns project IDs owned by the authenticated user.

### Controllers

- **Authentication (`authController.js`)** validates registration, hashes passwords with bcrypt, stores users, and verifies passwords on login.
- **Projects (`projectController.js`)** validates public GitHub repository URLs, creates an owned project with a generated API key, fetches the latest workflow result, and scopes list/check/delete operations by user ownership. Deleting a project also deletes its related issues, events, and alerts.
- **Issues (`issueController.js`)** finds issues only through projects owned by the current user. It returns issue details, validates status changes, and deletes related events with the issue.
- **Events (`eventController.js`)** accepts reports using a project's API key, groups repeated errors into issues, records each occurrence, reopens a resolved issue when it recurs, and checks for spikes.
- **Dashboard (`dashboardController.js`)** returns the signed-in user's recent issues and alerts, monitors, event totals, open issue count, and daily event counts.
- **Monitors (`monitorController.js`)** validates HTTP/HTTPS URLs, saves an owned endpoint, checks it immediately, and deletes it only when the requester owns it.

### Models and services

`server/src/models/index.js` defines the MongoDB documents:

- `User`: email and hashed password.
- `Project`: owner, display name, API key, GitHub repository, and latest CI/CD result.
- `Issue`: grouped error type/message, fingerprint, count, and status.
- `Event`: one occurrence attached to a project and issue.
- `Alert`: error-spike alert.
- `Monitor`: owner, endpoint URL, health, HTTP status, and response time.

`server/src/services/index.js` contains reusable application logic:

- `fingerprint` hashes an error's type, message, and stack location so repeated errors can share one issue.
- `isSpike` applies the threshold rule: at least ten current-hour events and more than three times the previous hour's count.
- `checkSpike` compares the last two hours and stores at most one alert per project per hour.
- `checkMonitor` requests an endpoint with a five-second timeout. HTTP statuses from 200 through 399 are healthy. A network failure or timeout records status `0` and a down state.
- `checkGitHub` reads the latest public Actions run, mapping it to a CI status. An empty run list becomes `unknown`; request failures are reported as unavailable.
- `checkProject` saves the latest repository result, and `checkAll` runs scheduled checks for saved projects and monitors.

## Main API routes

All paths below are prefixed with `/api`.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/register` | Public | Create an account |
| `POST` | `/login` | Public | Log in and receive a JWT |
| `POST` | `/events` | Project API key | Ingest an error event |
| `GET` | `/projects` | Login required | List the signed-in user's GitHub projects |
| `POST` | `/projects` | Login required | Add a project and check its latest run |
| `POST` | `/projects/:id/check` | Login required | Recheck an owned project's latest run |
| `DELETE` | `/projects/:id` | Login required | Delete an owned project and related error data |
| `GET` | `/dashboard` | Login required | Load dashboard summaries and API monitors |
| `GET` | `/issues/:id` | Login required | Read an issue owned through the user's project |
| `PATCH` | `/issues/:id` | Login required | Change an owned issue's status |
| `DELETE` | `/issues/:id` | Login required | Delete an owned issue and its events |
| `POST` | `/monitors` | Login required | Add and immediately check an API endpoint |
| `DELETE` | `/monitors/:id` | Login required | Delete an owned API monitor |

## Required backend test changes

The changes in `server/tests/api.test.js` implement the requested edge-case and ownership coverage. The complete backend suite currently contains 25 tests.

### Safer MongoDB test setup and cleanup

The suite creates a `MongoMemoryServer` before the tests, connects Mongoose to it, and drops the test database before each test. The updated hooks check Mongoose's connection state before dropping or disconnecting. Teardown uses `mongo?.stop()` so it does not throw a second error if MongoDB startup failed before `mongo` was assigned.

This cleanup guard does not resolve a platform permission error that prevents MongoDB Memory Server from binding its local port. It only avoids a confusing cleanup error after that initial startup failure.

### Deterministic GitHub response tests

The `createProject` test helper accepts mock workflow runs, an HTTP status, or a fetch error. It stubs `fetch`, so the tests do not depend on a live GitHub request.

- **No workflow runs:** an empty `workflow_runs` array must leave project creation successful and return CI status `unknown` with the no-runs message.
- **GitHub timeout:** a mocked `TimeoutError` must leave project creation successful and return CI status `unavailable` with the timeout message.

These tests verify the public API's response to GitHub edge cases, not the behavior of an actual five-second network timeout.

### Network failure for API health checks

The monitor test makes `fetch` reject as if the endpoint could not be reached. The API must still create and retain the monitor, returning it as down with status `0`. This is the service's representation for a failed request where there is no HTTP response code.

### Cross-user ownership checks

The tests create a resource for one account, then send requests authenticated as a second account:

- **Projects:** the second account's list is empty; it cannot recheck or delete the first account's project; the project remains present and visible to its owner.
- **Issues:** the second account receives 404 for reading, updating, and deleting the first account's issue. The owner can still read it.
- **Monitors:** the second account receives 404 when attempting to delete the first account's monitor, and the monitor remains. Its owner can then delete it successfully.

Using 404 for a resource outside the requester's ownership avoids exposing whether another user's resource exists.

### Existing backend test areas

The rest of the suite covers registration and login, protected routes, project validation and deletion, normal and unavailable GitHub checks, event ingestion and duplicate grouping, issue status/deletion, dashboard totals, successful and unsuccessful monitor checks, URL validation, and fingerprint/spike helper behavior.

## Running the backend tests

From the repository root:

```bash
cd server
npm test
```

The suite uses a temporary MongoDB instance and stubs external `fetch` requests. Its network-dependent setup still needs permission to bind a local port.

## Ignored local files

The root `.gitignore` excludes `.env` and other environment-specific files, installed `node_modules` directories, generated `dist` builds, and a local `init/` directory. `.env.example` files remain eligible to be committed as templates. `explain.md` is intentionally not ignored, so this documentation can be included with the project.
