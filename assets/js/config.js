/**
 * Frontend configuration.
 * When the static site is hosted on Vercel and the API is on Cloudflare Workers,
 * set API_BASE to your Worker URL, e.g. "https://dripdrops-api.<your-subdomain>.workers.dev"
 * Leave as "" when the API is served from the same origin (local Node server or Worker serving assets).
 */
window.DRIPDROPS_CONFIG = {
  API_BASE: ""
};
