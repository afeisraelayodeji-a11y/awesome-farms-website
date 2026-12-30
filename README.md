# AWESOME FARMS Website

A responsive farm business website with an Express backend, SQLite storage, customer registration/login, and a working contact enquiry form.

## Requirements
- Node.js 20 or newer
- npm
- Git (for version control)

## Run locally

```bash
npm install
cp .env.example .env
```

Edit `.env` and set `SESSION_SECRET` to a long random value. For example, generate one with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the generated value into `.env`, then start the server:

```bash
npm run dev
```

Open http://localhost:3000/gi.html (or http://localhost:3000).

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Check server status |
| POST | `/api/register` | Create a customer account |
| POST | `/api/login` | Sign in |
| GET | `/api/me` | Get the signed-in customer |
| POST | `/api/logout` | Sign out |
| POST | `/api/contact` | Save a contact enquiry |

The SQLite database is created automatically in `data/`. It is intentionally ignored by Git because it contains customer information. Do not commit `.env` or database files.

## Before production deployment
- Set `NODE_ENV=production` and a strong `SESSION_SECRET`.
- Serve the site over HTTPS.
- Configure backups and restricted access for the SQLite database.
- Add an administrator-only, authenticated way to review enquiries before making the site public for real customer use.
- Consider a managed database and persistent session store if deploying to serverless or multi-instance hosting.
