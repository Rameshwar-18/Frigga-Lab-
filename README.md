# PulseWatch

PulseWatch is a website and API monitoring project built with React, Express and Node.js. The current version checks the connection between the web client and the API. The incident rules run independently in the test suite. MongoDB integration and scheduled checks are planned.

The [build plan](docs/pulsewatch-build-plan.md) covers the first release, architecture, API, data model and test cases.

## Run locally

Use Node.js 22.19.0 or newer and npm 10 or newer. From the repository root, install both workspaces and start the development servers.

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173) and look for **API connected**. Select **Check again** to repeat the request. Vite proxies `/api` to Express. The [health endpoint](http://localhost:4000/api/v1/health) returns `{"service":"pulsewatch-api","status":"ok"}`. It checks only the API process.

No credentials are required. To change the default API port, copy [server/.env.example](server/.env.example) to `server/.env`, edit `PORT` and restart both servers. Keep credentials out of the client and Git. Mongoose is installed for the next step. The server does not connect to MongoDB yet.

## Commands

| Command from the root | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite client and Express API with automatic reload |
| `npm run dev -w client` or `npm run dev -w server` | Run only one workspace |
| `npm test` | Run the API and incident tests with Node's test runner |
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
  src/config/            Environment validation
  src/middleware/        JSON errors and unknown routes
  src/modules/health/    Health endpoint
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
