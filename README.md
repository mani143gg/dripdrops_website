# Drip Drops Micro Irrigations — static clone

Recreated from `https://dripdrops.free.site.pro/` using the original Site.pro `.sitebuilder` export.

- **Pages**: `index.html`, `about.html`, `gallery.html`, `service.html`, `contacts.html`
- **Assets**: `gallery/` contains the original image files (plus `gallery/thumbs/` and `gallery/work gallery/`) extracted from the `.sitebuilder` archive, so the logo, title banner, hero slideshow, section backgrounds, and photos are the real ones. `service-drip-installation.png`, `service-timer-setup.png`, and `service-web-monitoring.png` are the three service photos from the supplied "Our Services" screenshot; `binu_sir.jpg` and `chitra-tr.jpeg` are the drop-shaped mentor portraits on `about.html`, which also shows only `WhatsApp Image 2022-07-02 at 11.29.36 AM-ts1665771443.jpeg` under "A article in newspaper".
- **Styles/scripts**: `assets/css/style.css`, `assets/js/main.js`, `assets/js/gallery-images.js`
- **3D work carousel**: "Our work gallery" on `index.html` and `gallery.html` shows all photos from `gallery/work gallery/` as a 3D carousel (arrows, drag/swipe, keyboard, autoplay, click to zoom), with a static photo-grid fallback if scripts fail to load; `about.html` photo strips also use these photos. After adding or removing photos in `gallery/work gallery/`, regenerate the manifest, static grids, and cache-busting asset versions with `node scripts/update-gallery.js`.
- Site.pro free-plan ads and "requires upgrade" overlays are omitted.

Open `index.html` directly in a browser, or serve the folder with `python3 -m http.server`.
