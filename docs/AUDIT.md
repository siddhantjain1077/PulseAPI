# PulseAPI technical audit

Audited at commit `02dc9e2`. Everything below was read from code, not from the README.
Baseline: backend 8/8 tests pass, frontend lint and build are clean.

## Architecture as found

| Layer | Implementation |
| --- | --- |
| Frontend | React 19, Vite 7, React Router 7, Recharts, hand-written CSS. Deployed on Vercel. Source lives in `frontend/{pages,components,services}` with the entry in `frontend/src`. |
| Backend | Express 5 (CommonJS), `pg` pool, `node-cron`. Deployed on Render. |
| Database | Neon PostgreSQL. Five tables: `users`, `endpoints`, `endpoint_auth`, `api_logs`, `incidents`. |
| Schema changes | `config/initDb.js` runs `CREATE TABLE IF NOT EXISTS` and additive `ALTER`s at every boot. No versioning. |
| Auth | bcrypt passwords, one-day JWT in `localStorage`. |

## Working and worth keeping

- **Outbound request safety** (`services/endpointAuth.js`): private and reserved IP ranges are rejected, the resolved address is pinned, redirects are not followed, HTTPS is required with credentials, responses are size-capped.
- **Credential storage**: AES-256-GCM with a versioned format; only metadata reaches the browser.
- **Ownership checks**: every endpoint query filters by `user_id`.
- **Checker**: distinguishes auth failure from downtime, creates one incident per outage, resolves it on recovery, emails on the transition to down.
- Endpoint CRUD, bulk import, public status page, CORS allowlist.

## Defects found

| # | Defect | Effect |
| --- | --- | --- |
| 1 | The edit form loads the *redacted* URL and saves it back. | Editing an endpoint with `?api_key=...` in its URL overwrites the real key with `[REDACTED]` and silently breaks monitoring. |
| 2 | One credential that cannot be decrypted fails `GET /endpoints` with a 500. | A single bad row blanks the whole dashboard. |
| 3 | Scheduled runs can overlap, and checks run one at a time. | 10 s timeouts over a few dead endpoints exceed the one-minute tick; overlapping runs can open duplicate incidents. |
| 4 | Status can move to down in a manual check and a scheduled check at once. | Duplicate incidents; nothing in the schema prevents it. |
| 5 | Register and login return raw `error.message`. | Leaks database internals. |
| 6 | No rate limiting; no password length rule; Express 5 leaves `req.body` undefined on empty POSTs. | Brute force; unhandled 500s. |
| 7 | Public status is keyed by sequential user id and returns monitored URLs. | Anyone can enumerate accounts and read internal endpoint URLs. |
| 8 | `TIMESTAMP` columns are parsed in the server's local zone. | Correct on Render (UTC), wrong on a developer machine. |
| 9 | Expired sessions clear the token but do not redirect. | The user sits on a page of errors. |

## Incomplete or missing

- "API key management" exists only as *credentials for monitored endpoints*. PulseAPI issues no keys of its own.
- No pause, interval, timeout, custom header or body settings per endpoint.
- Logs are limited to 100 rows of one endpoint with client-side filtering.
- Incidents have no detail page, severity, timeline or notes.
- No analytics endpoints, anomaly detection, reports, notifications centre, global search or AI.
- The dashboard "response time" chart compares single latest checks; it is not a trend.

## Action needed from the repository owner

**Secrets are in public Git history.** `backend/.env` (database password, `JWT_SECRET`, `EMAIL_USER`, `EMAIL_PASS`) and `databseenv.env` (Railway MySQL credentials) were committed and later deleted, which does not remove them from history. Rotate the Gmail app password, `JWT_SECRET` and any database password that is still in use. Rotating `JWT_SECRET` signs everyone out once; it does not affect stored data.

## Decisions

| Decision | Reason |
| --- | --- |
| Keep Express, `pg`, Neon, Vercel, Render | Nothing found justifies replacement. |
| Numbered SQL migrations, additive only | Safe on production data; the previous release keeps working against the new schema, so rollback is a redeploy. |
| Keep every existing route and response shape | One exception: `url` is removed from the public status response (defect 7). The UI never displayed it. |
| `ONGOING` / `RESOLVED` stay the only incident states | Acknowledgement is a separate timestamp. Incidents still resolve only when a check succeeds, so closing one by hand cannot hide or duplicate a live outage. |
| Statistical anomaly detection in plain code | An LLM is the wrong tool for arithmetic. |
| AI sits behind one provider interface and is optional | With no key configured, everything else works. |
| Backend work lands before the redesign | The new pages need real endpoints; the alternative was mock data. |

## Implementation order

1. Migrations, monitoring improvements, security fixes
2. Analytics, logs, incidents, reports, access keys
3. AI service
4. Automated tests against a real PostgreSQL engine
5. Design system, application shell, pages
6. Browser verification and deployment guide
