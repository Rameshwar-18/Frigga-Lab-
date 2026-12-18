# PulseWatch

PulseWatch is a planned MERN application for monitoring websites and APIs. It will record scheduled health checks, flag repeated failures and show when a service recovers.

The [build plan](docs/pulsewatch-build-plan.md) covers the first release, architecture, API, data model and test cases.

## Incident rules

The first server module handles incident transitions independently of the scheduler, database and dashboard. A second consecutive failure confirms an outage. A missing observation breaks an unconfirmed streak but leaves an existing incident open. A pause interrupts an incident without reporting recovery.

Run the tests from the repository root with Node.js 22. No dependencies are required for this module.

```sh
node --test server/tests/incident.test.mjs
```

The [Code0 log](docs/code0-log.md) records the extension's role in reviewing test coverage.
