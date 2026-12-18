# PulseWatch

PulseWatch is a website and API monitoring project built with MongoDB, Express, React and Node.js. You can create an account, sign in, edit your display name, change your password, sign out and check the API and database connection. The incident rules run independently in the test suite. Scheduled website checks and the monitoring dashboard are planned.

The [build plan](docs/pulsewatch-build-plan.md) covers the first release, architecture, API, data model and test cases.

## Run locally

Use Node.js 22.19.0 or newer and npm 10 or newer. For accounts, configure [MongoDB and a session key](#connect-mongodb-atlas) before starting the servers. You can preview the service health page without credentials. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [Create account](http://localhost:5173/register) or [Sign in](http://localhost:5173/login). [Service health](http://localhost:5173/health) shows **API connected** without database credentials and **API and database connected** after a successful MongoDB ping. Select **Check again** to repeat the request. Vite proxies `/api` to Express.

## Connect MongoDB Atlas

1. Create an Atlas cluster. Give a dedicated [database user](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) the specific privilege `readWrite` on the `pulsewatch` database for that cluster.
2. Add the machine running Express to the project [IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/). If your public IP changes, update the entry and remove obsolete addresses.
3. If `server/.env` does not exist, copy [server/.env.example](server/.env.example) to that path. Set `MONGODB_URI` to the Node.js driver URI from Atlas with the database username and percent-encoded password. Keep the credentials local. Never put the URI in React, Git, screenshots or a `VITE_` variable.
4. Generate a random signing key once with the command below. Save the output as `SESSION_SECRET` in `server/.env`. A configured database requires a key of at least 32 characters. Keep this value private and consistent across restarts and app instances. Replacing it invalidates existing sessions.

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

5. After `npm ci`, run `npm run db:check` from the root. This explicit check pings MongoDB, inserts and reads one uniquely identified document in `pulsewatch.connection_checks`, then removes it. The empty collection can remain.
6. Start or restart `npm run dev` after changing `server/.env`. The default API port is 4000.

The server uses a shared Mongoose connection to the `pulsewatch` database. A blank URI enables API-only mode. With a configured URI, an initial connection failure stops startup. Check the IP list, credentials, DNS and cluster availability before restarting.

| Endpoint | Meaning |
| --- | --- |
| [GET /api/v1/health](http://localhost:4000/api/v1/health) | HTTP 200 while the API is running |
| [GET /api/v1/health/ready](http://localhost:4000/api/v1/health/ready) | HTTP 200 after a successful database ping, otherwise 503 with `unconfigured` or `unavailable` |

## Try the account workflow

1. Register with a display name, an email address and a passphrase of 15–128 characters. Refresh the account page to check that you stay signed in.
2. Save a new display name. Sign in to the same account in a private window and check the updated name.
3. In the first window, select **Password**, enter your current password and a new passphrase, then save. Refresh the private window. It should return to sign-in.
4. Sign out of the first window and revisit [Account settings](http://localhost:5173/account). Confirm that the old password fails and the new one works.

### Account API

All paths below start with `/api/v1/auth`. The React client sends same-origin requests with a session cookie. For POST and PATCH requests, include `X-PulseWatch-Request: 1` and send any body as JSON. A blank `MONGODB_URI` disables these routes with HTTP 503.

| Request | JSON fields | Result |
| --- | --- | --- |
| POST /register | `name`, `email`, `password` | 201 and a new session, or 409 for a duplicate email |
| POST /login | `email`, `password` | 200 and a fresh session, or 401 for incorrect credentials |
| GET /me | None | 200 with the signed-in profile, or 401 if signed out |
| PATCH /me | `name` | 200 with the updated profile |
| PATCH /password | `currentPassword`, `newPassword` | 200 with a new session and all older sessions revoked |
| POST /logout | None | 204 after destroying the current session |

Express validates inputs with Zod and hashes passwords with Argon2id. MongoDB stores the unique, normalized email and the password hash in `users`. The browser receives a signed, HttpOnly, SameSite=Lax cookie with a seven-day lifetime. Session data lives in `sessions` with an expiry index. Each protected request checks the stored session version against the user's current version. Changing a password increments that version.

For deployment, serve the built app and API on one HTTPS origin and set `NODE_ENV=production`. Use `TRUST_PROXY=1` only behind one trusted reverse proxy that overwrites forwarded headers and prevents direct access to Express.

**Current limits.** Registration, sign-in and password changes share a limit of 15 attempts per IP per 15 minutes within each server process. Multiple replicas would need a shared rate limiter. Accounts support self-service profile and password changes. Email verification, email changes, password recovery and administrator tools are outside this release.

## Commands

| Command from the root | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite client and Express API with automatic reload |
| `npm run dev -w client` or `npm run dev -w server` | Run only one workspace |
| `npm test` | Run offline account, API, database and incident tests with Node's test runner |
| `npm run db:check` | Verify live MongoDB read and write permissions |
| `npm run lint` | Check JavaScript and JSX with ESLint |
| `npm run format:check` | Verify formatting without editing files |
| `npm run format` | Apply Prettier formatting |
| `npm run build` | Build the React app into `client/dist` |
| `npm start` | Serve the API and built client together on [localhost:4000](http://localhost:4000) |

Stop the development servers before running the built app on the same port. Run `npm run build` before `npm start` and after changing the client.

## Repository layout

~~~text
client/
  src/app/               React app shell and styles
  src/features/auth/     Registration, login and account forms
  src/features/health/   API connection check
  public/                Static assets
server/
  src/app.js             Express application factory
  src/index.js           HTTP listener and client build location
  src/config/            Environment validation and database connection
  scripts/               Opt-in live database check
  src/middleware/        Session checks, JSON errors and unknown routes
  src/modules/auth/      Account storage, request validation and session routes
  src/modules/health/    Liveness and database readiness endpoints
  src/monitoring/        Incident state transitions
  tests/                 API and incident tests
docs/                    Build plan and development log
~~~

## Incident rules

The first server module handles incident transitions independently of the scheduler, database and dashboard. A second consecutive failure confirms an outage. A missing observation breaks an unconfirmed streak but leaves an existing incident open. A pause interrupts an incident without reporting recovery.

To run only the incident tests, use the following command from the repository root.

```sh
node --test server/tests/incident.test.mjs
```

## Development with Code0

Code0's Git Tree in VS Code helped compare implementation changes with tests for incident transitions and account sessions. The account review identified a profile update that could still go through after another device changed the password. A regression test now checks that the update fails and the old name stays intact. The [development log](docs/code0-log.md) records the checks and outcomes. Both reviews used the diff viewer. Code0 chat returned no usable suggestions, so these reviews are logged separately from AI assistance.
