# PulseAPI

<p align="center">
  <strong>A full-stack API monitoring and uptime tracking platform</strong>
</p>

<p align="center">
  Monitor REST APIs, track response times, inspect logs, detect incidents, and publish a public status page.
</p>

<p align="center">
  <a href="https://pulse-api-six.vercel.app">
    <img src="https://img.shields.io/badge/Live%20Demo-Vercel-black?style=for-the-badge&logo=vercel" alt="Live Demo" />
  </a>
  <a href="https://pulseapi-backend-9aw7.onrender.com/api/health">
    <img src="https://img.shields.io/badge/Backend-Render-purple?style=for-the-badge&logo=render" alt="Backend" />
  </a>
  <!-- <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" alt="MIT License" />
  </a> -->
</p>

---

## Live Deployment

| Service  | Platform      | URL                                                            |
| -------- | ------------- | -------------------------------------------------------------- |
| Frontend | Vercel        | [Open PulseAPI](https://pulse-api-six.vercel.app)              |
| Backend  | Render        | [Backend API](https://pulseapi-backend-9aw7.onrender.com) |
| Database | Neon          | PostgreSQL                                                        |

---

## Overview

PulseAPI is a full-stack API monitoring platform that helps developers track the availability and performance of their REST APIs.

Users can register monitored endpoints, automatically check their availability, inspect response-time history, review incidents, and manually trigger new checks from a dashboard.

The application also provides a public status page that can be shared without authentication.

---

## Features

### Authentication

* User registration and login
* Password hashing using bcrypt
* JWT-based authentication
* Protected dashboard and endpoint routes
* User-specific monitored endpoints
* Per-endpoint API keys, bearer tokens, Basic Auth, and custom headers
* Encrypted credential storage and authenticated endpoint tests

### Endpoint Monitoring

* Add REST API endpoints
* Delete existing endpoints
* Support for HTTP methods
* Automatic scheduled API checks
* Manual **Check Now** option
* Status-code tracking
* Response-time measurement
* Last-checked timestamp
* Uptime and downtime detection

### Dashboard

* View all monitored APIs
* Search endpoints
* Filter endpoints by status
* Sort newly created endpoints first
* View total, active, and failed endpoints
* Quickly open endpoint details
* Responsive web interface

### Endpoint Details

* Current endpoint status
* Last response status code
* Latest response time
* Historical monitoring logs
* Response-time chart
* Error messages
* Manual endpoint checks

### Bulk Import

Multiple endpoints can be added together using JSON.

Example:

```json
[
  {
    "name": "JSONPlaceholder Posts",
    "url": "https://jsonplaceholder.typicode.com/posts",
    "method": "GET",
    "category": "Testing"
  },
  {
    "name": "HTTPBin Healthy",
    "url": "https://httpbin.org/status/200",
    "method": "GET",
    "category": "Status Testing"
  },
  {
    "name": "HTTPBin Server Error",
    "url": "https://httpbin.org/status/500",
    "method": "GET",
    "category": "Failure Testing"
  }
]
```

### Incident Management

* Automatically detect endpoint failures
* Create incidents when an endpoint becomes unavailable
* Track ongoing and resolved incidents
* Store incident duration
* Display incident history
* Record associated error messages

### Public Status Page

* Publicly accessible endpoint status
* No login required
* Shareable user-specific status URL
* Displays current availability of monitored services

### Notifications

* Nodemailer email-service integration
* Can notify users when endpoint status changes
* Supports environment-based email credentials

---

## Tech Stack

### Frontend

| Technology   | Purpose                           |
| ------------ | --------------------------------- |
| React        | User interface                    |
| Vite         | Development and production builds |
| React Router | Client-side routing               |
| Axios        | API communication                 |
| Recharts     | Response-time charts              |
| CSS          | Application styling               |
| Vercel       | Frontend deployment               |

### Backend

| Technology     | Purpose                             |
| -------------- | ----------------------------------- |
| Node.js        | JavaScript runtime                  |
| Express.js     | REST API server                     |
| PostgreSQL     | Relational database                 |
| Neon           | Managed PostgreSQL                  |
| JSON Web Token | Authentication                      |
| bcryptjs       | Password hashing                    |
| Axios          | External API health checks          |
| node-cron      | Scheduled monitoring                |
| Nodemailer     | Email notifications                 |
| CORS           | Frontend-backend communication      |
| Render         | Backend hosting                     |

---

## System Architecture

```text
┌─────────────────────────┐
│      React Frontend     │
│         Vercel          │
└────────────┬────────────┘
             │ HTTPS / Axios
             ▼
┌─────────────────────────┐
│  Node.js + Express API  │
│          Render         │
└────────────┬────────────┘
             │ TLS PostgreSQL connection
             ▼
┌─────────────────────────┐
│    PostgreSQL Database  │
│          Neon           │
└─────────────────────────┘
             ▲
             │
┌────────────┴────────────┐
│ Scheduled API Checker   │
│ Axios + Node Cron       │
└─────────────────────────┘
```

---

## Project Structure

```text
PulseAPI/
│
├── backend/
│   ├── config/
│   │   ├── db.js
│   │   └── initDb.js
│   │
│   ├── controllers/
│   │   ├── authController.js
│   │   └── endpointController.js
│   │
│   ├── middleware/
│   │   └── authMiddleware.js
│   │
│   ├── routes/
│   │   ├── authRoutes.js
│   │   └── endpointRoutes.js
│   │
│   ├── services/
│   │   ├── apiChecker.js
│   │   └── emailService.js
│   │
│   ├── server.js
│   ├── package.json
│   └── package-lock.json
│
├── frontend/
│   ├── components/
│   │
│   ├── pages/
│   │   ├── AddEndpoint.jsx
│   │   ├── BulkImport.jsx
│   │   ├── Dashboard.jsx
│   │   ├── EndpointDetails.jsx
│   │   ├── Incidents.jsx
│   │   ├── Login.jsx
│   │   ├── PublicStatus.jsx
│   │   └── Register.jsx
│   │
│   ├── services/
│   │   └── api.js
│   │
│   ├── src/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   ├── index.css
│   │   └── main.jsx
│   │
│   ├── public/
│   ├── index.html
│   ├── vercel.json
│   ├── vite.config.js
│   ├── package.json
│   └── package-lock.json
│
├── .gitignore
├── CONTRIBUTING.md
├── LICENSE
└── README.md
```

---

## API Routes

### Authentication

| Method | Endpoint             | Authentication | Description            |
| ------ | -------------------- | -------------: | ---------------------- |
| POST   | `/api/auth/register` |             No | Register a user        |
| POST   | `/api/auth/login`    |             No | Log in and receive JWT |

### Endpoints

| Method | Endpoint                               | Authentication | Description                        |
| ------ | -------------------------------------- | -------------: | ---------------------------------- |
| GET    | `/api/endpoints`                       |            Yes | Get the user's monitored endpoints |
| POST   | `/api/endpoints`                       |            Yes | Add a new endpoint                 |
| PUT    | `/api/endpoints/:id`                   |            Yes | Update endpoint/authentication     |
| DELETE | `/api/endpoints/:id`                   |            Yes | Delete an endpoint                 |
| GET    | `/api/endpoints/:id`                   |            Yes | Get endpoint details               |
| POST   | `/api/endpoints/:id/check-now`         |            Yes | Manually check an endpoint         |
| POST   | `/api/endpoints/test-auth`             |            Yes | Test endpoint authentication       |
| GET    | `/api/endpoints/:id/logs`              |            Yes | Get monitoring logs                |
| POST   | `/api/endpoints/bulk-import`           |            Yes | Import multiple endpoints          |
| GET    | `/api/endpoints/incidents`             |            Yes | Get incident history               |
| GET    | `/api/endpoints/public-status/:userId` |             No | View public status data            |

### Health Check

| Method | Endpoint      | Description                          |
| ------ | ------------- | ------------------------------------ |
| GET    | `/api/health` | Check whether the backend is running |

Protected routes require:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

### Endpoint authentication

The `auth` object is optional when creating or bulk-importing endpoints. Existing JSON imports without it continue to work. Supported examples:

```json
{ "type": "API_KEY_HEADER", "headerName": "x-api-key", "value": "your-key" }
{ "type": "API_KEY_QUERY", "queryParamName": "api_key", "value": "your-key" }
{ "type": "BEARER", "value": "your-token" }
{ "type": "BASIC", "username": "your-user", "password": "your-password" }
{ "type": "CUSTOM_HEADERS", "headers": [{ "name": "x-tenant", "value": "your-value" }] }
{ "type": "NONE" }
```

Test unsaved credentials with authenticated `POST /api/endpoints/test-auth` using `{ "url": "https://api.example.com/health", "method": "GET", "auth": { ... } }`. Only a 2xx response passes; a successful response does not guarantee every permission or scope is valid. Saved settings can be edited with `PUT /api/endpoints/:id`; choose `NONE` to remove them. Credential values are encrypted with `CREDENTIAL_ENCRYPTION_KEY` and are never returned by endpoint APIs.

Authenticated checks require HTTPS. The backend rejects private/local network targets, pins validated public DNS addresses, and does not follow redirects, so credentials are not forwarded to a redirected host.

---

## Local Installation

### Prerequisites

Install the following:

* Node.js
* npm
* PostgreSQL (or a Neon connection string)
* Git

### Clone the repository

```bash
git clone https://github.com/siddhantjain1077/PulseAPI.git
cd PulseAPI
```

### Backend setup

```bash
cd backend
npm install
```

Create:

```text
backend/.env
```

Add:

```env
PORT=5000
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
JWT_SECRET=replace_with_a_long_random_secret
CREDENTIAL_ENCRYPTION_KEY=generate_a_32_byte_base64_key
FRONTEND_URL=http://localhost:5173
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_gmail_app_password
```

Generate the encryption key once and store it as a secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Use a PostgreSQL connection URL from Neon (or another PostgreSQL service). On startup PulseAPI creates its existing tables and safely adds the authentication/logging columns; it does not reset existing records.

Start the backend:

```bash
npm run dev
```

The backend will run at:

```text
http://localhost:5000
```

### Frontend setup

Open another terminal:

```bash
cd frontend
npm install
```

Create:

```text
frontend/.env.local
```

Add:

```env
VITE_API_URL=http://localhost:5000/api
```

Start the frontend:

```bash
npm run dev
```

The frontend will normally run at:

```text
http://localhost:5173
```

---

## Production Build

Build the frontend:

```bash
cd frontend
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

The backend does not require a compilation step. Start it using:

```bash
cd backend
npm start
```

---

## Deployment

### Frontend on Vercel

Use the following Vercel settings:

```text
Root Directory: frontend
Framework Preset: Vite
Build Command: npm run build
Output Directory: dist
Install Command: npm install
```

Add:

```env
VITE_API_URL=https://pulseapi-backend-9aw7.onrender.com/api
```

### Backend on Render

Use:

```text
Root Directory: backend
Start Command: npm start
```

Configure these environment variables in the Render service dashboard:

```env
DATABASE_URL=your_Neon_PostgreSQL_connection_string
JWT_SECRET=your_long_random_JWT_secret
CREDENTIAL_ENCRYPTION_KEY=your_32_byte_base64_or_64_character_hex_key
FRONTEND_URL=https://pulse-api-six.vercel.app
```

Keep the encryption key stable and private. Changing it without decrypting/re-encrypting saved endpoint credentials makes those credentials unavailable. Do not expose it through `VITE_*` variables or put it in Vercel.

Never commit real production credentials to GitHub.

---

## Testing APIs

### Healthy endpoint

```text
https://jsonplaceholder.typicode.com/posts/1
```

Expected result:

```text
Status: UP
HTTP status: 200
```

### Failure endpoint

```text
https://httpbin.org/status/500
```

Expected result:

```text
Status: DOWN
HTTP status: 500
```

### Slow endpoint

```text
https://httpbin.org/delay/3
```

Use this to test response-time tracking.

### Invalid-domain test

```text
https://invalid-pulseapi-test-12345.com
```

Use this to test network-error handling.

### Authentication checks and regression tests

In the UI, add or edit an API, choose an authentication type, enter the credentials, and use **Test authentication** before saving. To check a saved configuration again, open **Edit API**, leave saved secret fields empty to retain them, and test again. Use an API endpoint you own or are authorized to monitor.

Run the backend unit tests and frontend production build:

```bash
cd backend
npm test
cd ../frontend
npm run build
```

The test button distinguishes 2xx, 401, 403, redirects, other HTTP responses, timeouts, and network failures.

---

## Security Practices

* Passwords are hashed before being saved.
* Protected routes require JWT authentication.
* SQL parameters should use prepared statements.
* Environment variables are used for credentials.
* Monitored API credentials use AES-256-GCM encryption at rest and require a stable 32-byte `CREDENTIAL_ENCRYPTION_KEY`.
* Authenticated requests require HTTPS; redirects are not followed and private/local destinations are blocked.
* CORS restricts access to configured frontend origins.
* `.env` files must never be committed.
* Database and email credentials should be rotated if exposed.
* JWT secrets should be long, random, and production-specific.

---

## Troubleshooting

### `VITE_API_URL is missing`

Create `frontend/.env.local` for local development or add `VITE_API_URL` in Vercel, then rebuild the frontend.

### CORS error

Confirm the frontend URL is present in the backend CORS allowlist or the Render `FRONTEND_URL` variable.

### Database variables are undefined

Create `backend/.env.local` locally or configure the variables in Render.

### PostgreSQL connection failure

Verify that `DATABASE_URL` is the Neon PostgreSQL connection string and includes the required SSL settings.

### Render cannot find a module

Render runs on Linux, so filenames and imports are case-sensitive.

Example:

```text
authRoutes.js
```

must match:

```js
require("./routes/authRoutes");
```

### White screen after deployment

Open the browser Console and verify that:

```text
VITE_API_URL
```

is included during the Vercel build.

---

## Roadmap

* [ ] Custom monitoring intervals
* [ ] Slack and Discord alerts
* [ ] Webhook notifications
* [x] API-key and custom-header support
* [ ] SSL certificate expiry monitoring
* [ ] Multi-region monitoring
* [ ] Team workspaces
* [ ] Role-based access control
* [ ] Export logs as CSV
* [ ] Advanced uptime reports
* [ ] Dark and light themes
* [ ] Docker support
* [ ] Automated backend and frontend tests
* [ ] GitHub Actions CI/CD workflow

---

## Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a feature branch:

```bash
git checkout -b feature/feature-name
```

3. Commit the changes:

```bash
git commit -m "Add feature name"
```

4. Push the branch:

```bash
git push origin feature/feature-name
```

5. Create a pull request.

Read [CONTRIBUTING.md](CONTRIBUTING.md) for more information.

---

## Author

**Siddhant Jain**

* GitHub: [@siddhantjain1077](https://github.com/siddhantjain1077)
* Project: [PulseAPI](https://github.com/siddhantjain1077/PulseAPI)



<p align="center">
  Built with React, Node.js, Express, PostgreSQL, Render and Vercel.
</p>
