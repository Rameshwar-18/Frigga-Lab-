# PulseWatch

PulseWatch is a website and API monitoring project built with MongoDB, Express, React and Node.js. The current version checks the connection from the web client through Express to MongoDB. The incident rules run independently in the test suite. Scheduled website checks are planned.

The [build plan](docs/pulsewatch-build-plan.md) covers the first release, architecture, API, data model and test cases.

## Run locally

Use Node.js 22.19.0 or newer and npm 10 or newer. From the repository root, install both workspaces and start the development servers.

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). The page shows **API connected** when running without database credentials and **API and database connected** after a successful MongoDB ping. Select **Check again** to repeat the request. Vite proxies `/api` to Express.

## Connect MongoDB Atlas

1. Create an Atlas cluster. Give a dedicated [database user](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) the specific privilege `readWrite` on the `pulsewatch` database for that cluster.
2. Add the machine running Express to the project [IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/). If your public IP changes, update the entry and remove obsolete addresses.
3. If `server/.env` does not exist, copy [server/.env.example](server/.env.example) to that path. Set `MONGODB_URI` to the Node.js driver URI from Atlas with the database username and percent-encoded password. Keep the credentials local. Never put the URI in React, Git, screenshots or a `VITE_` variable.
4. Run `npm run db:check` from the root. This explicit check pings MongoDB, inserts and reads one uniquely identified document in `pulsewatch.connection_checks`, then removes it. The empty collection can remain.
5. Restart `npm run dev` after changing `server/.env`. Set `PORT` there to override the default API port of 4000.

The server uses a shared Mongoose connection to the `pulsewatch` database. A blank URI enables API-only mode. With a configured URI, an initial connection failure stops startup. Check the IP list, credentials, DNS and cluster availability before restarting.

| Endpoint | Meaning |
| --- | --- |
| [GET /api/v1/health](http://localhost:4000/api/v1/health) | HTTP 200 while the API is running |
| [GET /api/v1/health/ready](http://localhost:4000/api/v1/health/ready) | HTTP 200 after a successful database ping, otherwise 503 with `unconfigured` or `unavailable` |

## Commands

| Command from the root | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite client and Express API with automatic reload |
| `npm run dev -w client` or `npm run dev -w server` | Run only one workspace |
| `npm test` | Run offline API, database and incident tests with Node's test runner |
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
  src/features/health/   API connection check
  public/                Static assets
server/
  src/app.js             Express application factory
  src/index.js           HTTP listener and client build location
  src/config/            Environment validation and database connection
  scripts/               Opt-in live database check
  src/middleware/        JSON errors and unknown routes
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

The [Code0 log](docs/code0-log.md) records the extension's role in reviewing test coverage.
