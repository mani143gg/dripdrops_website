# Drip Drops Micro Irrigations — website + admin panel

Recreated from `https://dripdrops.free.site.pro/` using the original Site.pro `.sitebuilder` export, extended with an admin panel, described gallery posts, service/appointment booking, two-admin availability, and WhatsApp backend notifications.

## Pages
- `index.html`, `about.html`, `gallery.html`, `service.html`, `contacts.html`
- `admin.html` — password-protected admin panel
- Site.pro free-plan ads and "requires upgrade" overlays are omitted.

## Assets
- `gallery/` contains the original export images (plus `gallery/thumbs/` and `gallery/work gallery/`), so the logo, title banner, hero slideshow, section backgrounds, and photos are the real ones.
- `service-drip-installation.png`, `service-timer-setup.png`, `service-web-monitoring.png` — the three service photos from the supplied "Our Services" screenshot.
- `binu_sir.jpg` and `chitra-tr.jpeg` — drop-shaped mentor portraits on `about.html`, which also shows only `WhatsApp Image 2022-07-02 at 11.29.36 AM-ts1665771443.jpeg` under "A article in newspaper".
- Styles/scripts: `assets/css/style.css`, `assets/js/main.js`, `assets/js/gallery-images.js`, `assets/js/posts.js`, `assets/js/booking.js`, `assets/js/admin.js`.

## 3D work carousel
"Our work gallery" on `index.html` and `gallery.html` shows all photos from `gallery/work gallery/` as a 3D carousel (arrows, drag/swipe, keyboard, autoplay, click to zoom), with a static photo-grid fallback if scripts fail to load; `about.html`'s photo strip uses the same photos. After adding or removing photos in `gallery/work gallery/`, run `node scripts/update-gallery.js` to regenerate the manifest, static grids, and cache-busting asset versions.

## Running locally (with backend)
```bash
cp .env.example .env      # set ADMIN_PASSWORD, admin phones, and WhatsApp credentials
npm install
npm start                 # http://localhost:3000
```
Admin panel: `http://localhost:3000/admin.html`. Data is stored in `data/*.json` and uploaded files in `uploads/`.

### Admin panel features
- **Admin availability**: two admins are configured (`ADMIN_1_*`, `ADMIN_2_*`). Mark either admin unavailable for any date from the panel, or let them send a WhatsApp message with the keyword `UNAVAILABLE` (or `UNAVAILABLE YYYY-MM-DD`) to their registered WhatsApp number. Send `AVAILABLE` (or `AVAILABLE YYYY-MM-DD`) to restore availability. Keywords are configurable with `ADMIN_UNAVAILABLE_TEXT` / `ADMIN_AVAILABLE_TEXT`; without a date, today's date (Asia/Kolkata) is used.
- **Gallery posts**: upload 1–10 images with one description per post. Posts appear on `gallery.html` in the "Latest updates" Instagram-style feed — images and description only, no likes/comments. Multiple images use an Instagram-style horizontal swipe carousel with arrows and dot indicators.
- **Availability slots**: add date/time slots, assign a specific admin or "Any available admin", toggle availability, or delete slots. Slots on a date when the assigned admin (or both admins for unassigned slots) are unavailable are automatically hidden online.
- **Bookings**: view customer bookings, assigned admin, and WhatsApp delivery status.

### Customer booking
- `service.html` ("Book a service") and `contacts.html` ("Book an appointment") include an interactive month calendar driven by `GET /api/calendar` and `GET /api/slots?available=1`. Dates with bookable slots are selectable; dates where admins are blocked (via the admin panel or WhatsApp keyword), fully booked, or have no slots are disabled with a reason shown on hover. Selecting a date shows its available times with the assigned admin's name.
- On booking, the backend marks the slot unavailable, assigns an admin, and sends a WhatsApp message via Meta WhatsApp Cloud API (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TO` in `.env`).

### WhatsApp setup (backend)
In `.env`, set:
- `WHATSAPP_TOKEN` — Meta WhatsApp Cloud API access token
- `WHATSAPP_PHONE_NUMBER_ID` — WhatsApp Business phone number ID
- `WHATSAPP_TO` — business number to receive booking notifications (international digits, e.g. `919400406661`)
- `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET` — for the webhook at `/webhook/whatsapp` that receives admin availability messages (verify + HMAC signature checked)
- `ADMIN_1_NAME`, `ADMIN_1_PHONE`, `ADMIN_2_NAME`, `ADMIN_2_PHONE` — the two admins' names and WhatsApp numbers (international digits)

When WhatsApp credentials are not set, bookings are still saved and slots marked unavailable, and the admin panel shows "WhatsApp not sent — WhatsApp not configured".

## Cloudflare + Vercel deployment (recommended for live)
- **`cloudflare/`** holds the backend microservice: Cloudflare Worker (`cloudflare/src/index.js`), D1 database migrations (`cloudflare/migrations/`), and `wrangler.toml`. It implements the same API as `server.js` — posts, slots, calendar, bookings, two-admin availability, WhatsApp webhook, and uploaded images — backed by D1 only (gallery uploads stored as D1 BLOBs, no R2). See `cloudflare/README.md` for step-by-step deployment.
- **`assets/js/config.js`** sets `window.DRIPDROPS_CONFIG.API_BASE`. Leave it `""` for same-origin/local Node, or set it to your Worker URL (`https://dripdrops-api.<subdomain>.workers.dev`) when deploying the static site to Vercel. Set `ALLOWED_ORIGINS` in `cloudflare/wrangler.toml` to your Vercel domain for cross-origin admin cookies.
- Deploy the root folder to Vercel as a static site (`vercel.json` included); the static calendar colors distinguish **available** (green), **admin unavailable** (red, struck through), **fully booked** (amber), and **no slots** (grey).

> **Note:** GitHub Pages is static hosting, so `/api/...`, `/webhook/whatsapp`, uploads, and WhatsApp messages work only when running the Node server (`npm start`) or deploying the Cloudflare Worker microservice. The GitHub Pages demo serves the static pages and 3D carousel without the backend APIs.
