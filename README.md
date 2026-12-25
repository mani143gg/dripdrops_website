# Drip Drops Micro Irrigations — website + admin panel

Recreated from `https://dripdrops.free.site.pro/` using the original Site.pro `.sitebuilder` export, extended with an admin panel, described gallery posts, and appointment booking with WhatsApp backend notifications.

## Pages
- `index.html`, `about.html`, `gallery.html`, `service.html`, `contacts.html`
- `admin.html` — password-protected admin panel
- Site.pro free-plan ads and "requires upgrade" overlays are omitted.

## Assets
- `gallery/` contains the original export images (plus `gallery/thumbs/` and `gallery/work gallery/`), so the logo, title banner, hero slideshow, section backgrounds, and photos are the real ones.
- `service-drip-installation.png`, `service-timer-setup.png`, `service-web-monitoring.png` — the three service photos from the supplied "Our Services" screenshot.
- `binu_sir.jpg` and `chitra-tr.jpeg` — drop-shaped mentor portraits on `about.html`, which also shows only `WhatsApp Image 2022-07-02 at 11.29.36 AM-ts1665771443.jpeg` under "A article in newspaper".
- `styles/scripts`: `assets/css/style.css`, `assets/js/main.js`, `assets/js/gallery-images.js`, `assets/js/posts.js`, `assets/js/booking.js`, `assets/js/admin.js`.

## 3D work carousel
"Our work gallery" on `index.html` and `gallery.html` shows all photos from `gallery/work gallery/` as a 3D carousel (arrows, drag/swipe, keyboard, autoplay, click to zoom), with a static photo-grid fallback if scripts fail to load; `about.html`'s photo strip uses the same photos. After adding or removing photos in `gallery/work gallery/`, run `node scripts/update-gallery.js` to regenerate the manifest, static grids, and cache-busting asset versions.

## Running locally (with backend)
```bash
cp .env.example .env      # set ADMIN_PASSWORD and WhatsApp credentials
npm install
npm start                 # http://localhost:3000
```
Admin panel: `http://localhost:3000/admin.html`. Data is stored in `data/*.json` and uploaded files in `uploads/`.

### Admin panel features
- **Gallery posts**: upload 1–10 images with one description per post. Posts appear on `gallery.html` in the "Latest updates" Instagram-style feed — images and description only, no likes/comments. Multiple images use an Instagram-style horizontal swipe carousel with arrows and dot indicators.
- **Appointment slots**: add date/time slots, toggle availability, or delete slots.
- **Bookings**: view customer bookings and WhatsApp delivery status.

### Customer appointment booking
`contacts.html` has a "Book an appointment" section showing available slots. On booking, the backend marks that slot unavailable and sends a WhatsApp message (via Meta WhatsApp Cloud API) to the configured business number.

### WhatsApp setup (backend)
In `.env`, set:
- `WHATSAPP_TOKEN` — Meta WhatsApp Cloud API access token
- `WHATSAPP_PHONE_NUMBER_ID` — WhatsApp Business phone number ID
- `WHATSAPP_TO` — business number to receive booking notifications (international digits, e.g. `919400406661`)

When these are not set, bookings are still saved and marked unavailable, and the admin panel shows "WhatsApp not sent — WhatsApp not configured".

> **Note:** GitHub Pages is static hosting, so `/api/...`, uploads, and WhatsApp messages work only when running the Node server (`npm start`) or deploying `server.js` to a host that supports Node.js (e.g. Render, Railway, Fly.io, VPS). The GitHub Pages demo serves the static pages and 3D carousel without the backend APIs.
