# Drip Drops backend microservice (Cloudflare)

This folder contains the Cloudflare Worker API, D1 database schema/migrations, and R2 upload bucket binding for the Drip Drops site. It replaces the local Node `server.js` + `data/*.json` + `uploads/` with edge-hosted services so the static site can be deployed to Vercel (or GitHub Pages) while all API, database, and WhatsApp logic runs on Cloudflare.

## Folder layout
```
cloudflare/
  wrangler.toml                 # Worker, D1, R2 bindings and non-secret vars
  migrations/0001_init.sql      # D1 database migration
  src/index.js                  # Worker: /api/*, /webhook/whatsapp, /uploads/*
  README.md                     # This guide
```

## Data migration map
| Local Node server | Cloudflare |
|---|---|
| `server.js` | `cloudflare/src/index.js` (Worker) |
| `data/admins.json` | D1 `admins` + `admin_unavailable_dates` |
| `data/slots.json` | D1 `slots` |
| `data/bookings.json` | D1 `bookings` |
| `data/posts.json` | D1 `posts` |
| `data/sessions.json` / in-memory sessions | D1 `sessions` |
| `uploads/` files | R2 bucket `dripdrops-uploads`, served at `/uploads/:key` |

The API contract (`/api/posts`, `/api/admin/*`, `/api/slots`, `/api/calendar`, `/api/bookings`, `/webhook/whatsapp`) is identical to `server.js`, so no frontend logic needs to change — only `assets/js/config.js`.

## Deploy steps
```bash
cd cloudflare
npm install -g wrangler
npx wrangler login

# 1. Create D1 database and paste its database_id into wrangler.toml
npx wrangler d1 create dripdrops-db

# 2. Create R2 bucket for uploaded post images
npx wrangler r2 bucket create dripdrops-uploads

# 3. Apply the migration (local first, then remote)
npx wrangler d1 migrations apply dripdrops-db --local
npx wrangler d1 migrations apply dripdrops-db --remote

# 4. Set secrets (never commit these)
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_1_PHONE          # international digits, e.g. 919400406661
npx wrangler secret put ADMIN_2_PHONE          # international digits, e.g. 9744459991
npx wrangler secret put WHATSAPP_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
npx wrangler secret put WHATSAPP_APP_SECRET
npx wrangler secret put WHATSAPP_VERIFY_TOKEN

# 5. Deploy the Worker
npx wrangler deploy
```
Worker URL will be `https://dripdrops-api.<your-subdomain>.workers.dev`.

### CORS / cookies for Vercel
When the frontend is on Vercel and the API is on `workers.dev`, set the Worker var `ALLOWED_ORIGINS` to your Vercel origin(s), comma-separated:
```toml
[vars]
ALLOWED_ORIGINS = "https://your-project.vercel.app"
```
The Worker then sends `Access-Control-Allow-Credentials: true` and `SameSite=None; Secure` cookies so admin login works cross-origin.

### Frontend configuration
Edit `assets/js/config.js` at the project root:
```js
window.DRIPDROPS_CONFIG = {
  API_BASE: "https://dripdrops-api.<your-subdomain>.workers.dev"
};
```
`assets/js/admin.js`, `booking.js`, and `posts.js` automatically prepend `API_BASE` to all API calls. Leave `API_BASE` empty (`""`) when running the local Node server (`npm start`).

### WhatsApp webhook
In Meta's app webhook settings, set the callback URL to `https://dripdrops-api.<your-subdomain>.workers.dev/webhook/whatsapp` and the verify token to the `WHATSAPP_VERIFY_TOKEN` secret. Subscribe to the `messages` field. Admin availability keywords (`UNAVAILABLE`, `AVAILABLE`, optionally followed by `YYYY-MM-DD`) then update D1 directly.

## Local testing (Wrangler dev)
```bash
cd cloudflare
npx wrangler dev --local --port 8787
```
Then set `API_BASE` to `http://127.0.0.1:8787` temporarily, or call the Worker directly with curl.
