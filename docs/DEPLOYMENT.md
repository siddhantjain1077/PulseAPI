# Deploying PulseAPI 2.0

The hosting stays the same: Vercel (frontend), Render (backend), Neon (PostgreSQL). Deploy the **backend first**, because the 2.0 frontend calls routes that 1.x does not have.

## Before you deploy

1. **Rotate exposed secrets.** Earlier commits in the public Git history contain deleted `.env` files. Deleting a file does not remove it from history. Replace the database password, `JWT_SECRET` (this signs everyone out) and the Gmail app password. Do not change `CREDENTIAL_ENCRYPTION_KEY` unless it was exposed too: saved endpoint credentials cannot be decrypted without it.
2. **Make a restore point.** Create a Neon branch from production.
3. **Try the upgrade on a copy.** Point a local backend at that Neon branch with its scheduled checks and emails in mind: it will check every endpoint in the copy, including any `POST`, `PUT` or `DELETE` ones, and will send alerts if `EMAIL_USER` and `EMAIL_PASS` are set. Confirm that you can sign in and see existing data.

## Backend on Render

Root directory `backend`, build command `npm ci`, start command `npm start`, health check path `/api/health/ready`.

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon connection string |
| `JWT_SECRET` | Yes | Long and random |
| `CREDENTIAL_ENCRYPTION_KEY` | Yes | Keep the existing value |
| `FRONTEND_URL` | Yes | `https://pulse-api-six.vercel.app` |
| `EMAIL_USER`, `EMAIL_PASS` | No | Gmail address and app password for alerts |
| `ANTHROPIC_API_KEY` | No | Turns the AI features on |
| `AI_ENABLED` | No | `false` turns AI off without removing the key |
| `AI_AUTO_ANALYZE` | No | `false` stops automatic analysis after three failed checks |
| `AI_MODEL` | No | Default `claude-opus-5-6` |
| `AI_USER_DAILY_LIMIT` | No | Default 50 requests per user in 24 hours |
| `AI_GLOBAL_DAILY_LIMIT` | No | Default 500 requests for the server in 24 hours |

Migrations run when the server starts. Each one runs in a transaction, is recorded in `schema_migrations` and runs once. They only add tables, columns and indexes. If one fails, the server does not start and that migration is rolled back.

Check the result:

```bash
curl https://pulseapi-backend-9aw7.onrender.com/api/health/ready
```

**Free plan:** Render puts a free service to sleep when it gets no traffic, and monitoring stops while it sleeps. Use a paid instance, or an external uptime service that requests `/api/health`, if checks must run around the clock.

## Frontend on Vercel

Root directory `frontend`, framework Vite, output `dist`, and `VITE_API_URL=https://pulseapi-backend-9aw7.onrender.com/api`. Never put a secret in a `VITE_*` variable: it is published to every visitor.

## AI features

* Only the backend holds the key. The browser never sees it.
* Credentials, tokens and secret-looking values are redacted before a request is sent. Endpoint names, error messages, status codes and timings are sent.
* `claude-opus-5-6` requires 30-day data retention on the Anthropic account. With zero data retention, set `AI_MODEL=claude-opus-5-5`.
* If the model declines a request, Anthropic may answer with a fallback model. The model shown in the app is the one that answered.
* Usage is billed to your Anthropic account. The daily limits cap the number of requests, not the cost.

## Rolling back

Redeploy the previous Vercel and Render releases. Leave the database alone: the migrations only add to it, so 1.x is expected to keep working. That is by design and has not been tested against a live 1.x release. Use the Neon branch from step 2 if data itself has to be restored.

## Known limits

* Run one backend instance. The scheduler and rate limits live in memory, so two instances would check endpoints twice.
* Check history is kept forever. Watch the size of `api_logs` on Neon.
* Passwords for new accounts need 8 to 72 characters. Existing passwords still work.
* The public status API no longer returns endpoint URLs.
