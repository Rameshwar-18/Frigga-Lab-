# Deploy PulseWatch

The application uses one public HTTPS origin. Express serves the built React client, browser routes and `/api/v1`. A separate Node worker runs scheduled probes and delivers queued alerts. Use a host with two long-running processes. A static site alone cannot run the worker.

## 1. Build a release

Use the repository root as the working directory for both processes. Use Node.js 22.19 or newer and npm 10 or newer. Build once for the target operating system, keeping the workspace layout, runtime dependencies and `client/dist` together.

```sh
npm ci --include=dev
npm run lint
npm run format:check
npm test
npm run test:worker
npx playwright install chromium
npm run test:e2e
```

The last command builds the client and tests the result in a browser. The test runner needs Chromium's operating system dependencies and a MongoDB binary. Run tests in a separate build environment if the host cannot start disposable databases. The production build command on that host is `npm ci --include=dev && npm run build`. Keep the same revision for web and worker.

## 2. Set runtime variables

Use the host's runtime secret settings. Keep values out of source control and Vite variables. Use the same configuration for both processes, except for an assigned web port. [server/.env.example](../server/.env.example) describes local defaults.

| Setting | Deployment value |
| --- | --- |
| `NODE_ENV` | `production` for both processes. The local health targets are then disabled. |
| `PORT` | The port assigned to Express by the host. Defaults to 4000. |
| `MONGODB_URI` | A replica set or sharded cluster. The app selects the `pulsewatch` database. Allow the outgoing addresses of both processes in Atlas. |
| `SESSION_SECRET` | A random secret of at least 32 characters. Keep it stable across redeployments. |
| `TRUST_PROXY` | Set to `1` only behind a single trusted HTTPS reverse proxy that replaces forwarded headers. Block direct public access to the internal HTTP port. |
| `PROBE_TARGETS` | JSON array of 1–50 approved HTTPS endpoints with unique, stable IDs. Keep secrets out of labels. |
| `MAIL_MODE` | Start with `preview`. Set `smtp` on both processes to enable real delivery. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Required for SMTP, with port 587 as the default. Use 465 for implicit TLS. |

Replace the example URL with an endpoint you own or have permission to monitor. Reusing an ID for a different endpoint would mix their histories.

```json
[{"id":"checkout","label":"Checkout API","url":"https://example.com/health"}]
```

Run `npm run deploy:check` with runtime settings and the built client available. It checks configuration and the presence of the client entry file without connecting to MongoDB or sending requests. A pass cannot confirm network access, proxy behavior, credentials or email delivery.

## 3. Start and verify

| Process | Start command | What to check |
| --- | --- | --- |
| Web | `npm start` | Route HTTPS traffic to Express. `GET /api/v1/health` reports process liveness. `GET /api/v1/health/ready` must return 200 with a connected database. |
| Worker | `npm run worker` | Start one continuously running instance. Check the approved target count in the startup log. There is no public worker port. |

1. Open `/register` over HTTPS. Sign in and refresh the dashboard to confirm the session persists. If you see `HTTPS_REQUIRED`, check proxy forwarding and access restrictions.
2. Add an approved monitor, close the tab, wait two intervals and reopen it. Check that the timestamps advanced. API readiness alone cannot confirm worker activity. Monitor the worker process separately and alert on stale results.
3. Publish a test page with a safe label. Open its link in a signed-out window, then unpublish it and refresh. Use a dedicated test inbox to verify SMTP before relying on delivered alerts.
4. If a release fails, stop the new worker, restore the previous tested web and worker revision with compatible settings, and repeat the checks. Review database compatibility before rolling back any schema change.

## Pilot limits

Registration is open wherever the application is reachable. Signed-in users can select any approved target. Restrict access to a trusted pilot audience and choose the catalog accordingly. This version runs probes from one location and measures completed check success. Missed checks do not count toward that percentage. An external monitor is needed to detect a failure of PulseWatch itself.
