# Software Project Monitoring System

A small web app for checking public GitHub Actions builds and separately monitoring deployed API endpoints.

## What it does

- **CI/CD checks:** Add a software name and public GitHub repository URL. The server reads the repository's latest GitHub Actions run and displays its status, branch, and link.
- **API health checks:** Add a deployed HTTP or HTTPS endpoint. The server checks its HTTP response and response time.
- **Accounts:** Register and log in to keep each user's projects and API monitors separate.
- **Automatic refresh:** The server runs checks every minute. The dashboard refreshes its displayed results every 10 seconds, and repositories can be checked manually.

This app observes CI results; it does not start workflows, build software, or deploy applications. GitHub checks currently support public repositories only.

## Requirements

- Node.js 22.12 or newer
- MongoDB running locally, or a MongoDB connection string

## Run locally

### 1. Configure the backend

Copy the server environment example and set a secure JWT secret:

```bash
cp server/.env.example server/.env
```

Edit `server/.env`:

```env
MONGO_URI=mongodb://127.0.0.1:27017/devsentry
JWT_SECRET=your-long-random-secret
PORT=5000
```

Generate a secret with:

```bash
openssl rand -base64 48
```

The server does not load `.env` automatically. From the `server` directory, start it with:

```bash
npm install
node --env-file=.env src/server.js
```

The API will listen at `http://localhost:5000`.

### 2. Configure and run the frontend

In another terminal:

```bash
cp client/.env.example client/.env
cd client
npm install
npm run dev
```

Open the local URL printed by Vite. By default, the frontend calls `http://localhost:5000`. Change `VITE_API_URL` in `client/.env` if the backend is hosted elsewhere; restart Vite after changing it.

### 3. Start monitoring

1. Register an account or log in.
2. Under **CI/CD checks**, enter a software name and a public repository URL such as `https://github.com/owner/repository`.
3. Under **API health checks**, enter the deployed health endpoint, for example `https://api.example.com/health`.
4. Review the CI status and API status in their separate sections.

For CI/CD, the repository must have GitHub Actions workflows and at least one workflow run. If it has no runs, the dashboard reports that no runs were found. API endpoints returning HTTP status codes from 200 through 399 are considered healthy; requests time out after five seconds.

## Commands

Run backend API tests (they use a temporary MongoDB instance):

```bash
cd server
npm test
```

Build or lint the frontend:

```bash
cd client
npm run build
npm run lint
```

The first backend test run may download the temporary MongoDB binary if it is not already available.

## Environment variables

| Variable | Used by | Default / purpose |
| --- | --- | --- |
| `MONGO_URI` | Server | `mongodb://127.0.0.1:27017/devsentry` |
| `JWT_SECRET` | Server | Signs login tokens. Set a strong value, especially in production. |
| `PORT` | Server | `5000` |
| `VITE_API_URL` | Client | `http://localhost:5000`; base URL for the backend API. |

Example files: [`server/.env.example`](./server/.env.example) and [`client/.env.example`](./client/.env.example). Do not commit real `.env` files or secrets.

## Project layout

```text
client/   React and Vite dashboard
server/   Express API, MongoDB models, and monitoring checks
```
# frigga-assignment
