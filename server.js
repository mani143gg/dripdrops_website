const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const UPLOADS_DIR = path.join(ROOT, 'uploads');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'dripdrops-admin';
const SESSION_SECRET = process.env.SESSION_SECRET || 'dripdrops-session-secret';

for (const dir of [DATA_DIR, UPLOADS_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
  } catch {
    return fallback;
  }
}
function writeJson(file, data) {
  const target = path.join(DATA_DIR, file);
  const tmp = target + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, target);
}

function uid() {
  return Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
}
function nowIso() {
  return new Date().toISOString();
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i === -1) return;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

const sessions = new Map(); // token -> { createdAt }
function makeToken() {
  return crypto.randomBytes(24).toString('hex');
}
function signToken(token) {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(token).digest('hex');
  return token + '.' + sig;
}
function verifySigned(signed) {
  if (!signed || !signed.includes('.')) return null;
  const token = signed.slice(0, signed.lastIndexOf('.'));
  if (signToken(token) !== signed) return null;
  return sessions.has(token) ? token : null;
}
function setSessionCookie(res, signed) {
  res.setHeader('Set-Cookie', `dd_admin=${encodeURIComponent(signed)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 12}`);
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'dd_admin=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}
function requireAdmin(req, res, next) {
  const cookies = parseCookies(req);
  const token = verifySigned(cookies.dd_admin);
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  req.adminToken = token;
  next();
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = (path.extname(file.originalname || '').toLowerCase() || '.jpg').replace(/[^a-z0-9.]/g, '');
    cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|png|webp|gif|avif)$/i.test(file.mimetype)) return cb(null, true);
    cb(new Error('Only image files are allowed'));
  }
});

// --- Auth ---
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body || {};
  if (!password || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Invalid password' });
  }
  const token = makeToken();
  sessions.set(token, { createdAt: nowIso() });
  setSessionCookie(res, signToken(token));
  res.json({ ok: true });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  sessions.delete(req.adminToken);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => {
  const cookies = parseCookies(req);
  const token = verifySigned(cookies.dd_admin);
  res.json({ authenticated: !!token });
});

// --- Posts (Instagram-like gallery posts) ---
app.get('/api/posts', (_req, res) => {
  const posts = readJson('posts.json', [])
    .filter((p) => p && p.published !== false)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  res.json({ posts });
});

app.get('/api/admin/posts', requireAdmin, (_req, res) => {
  const posts = readJson('posts.json', [])
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  res.json({ posts });
});

app.post('/api/admin/posts', requireAdmin, upload.array('images', 10), (req, res) => {
  const description = String((req.body && req.body.description) || '').trim();
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'At least one image is required' });
  if (!description) {
    // cleanup uploaded files
    files.forEach((f) => fs.unlink(path.join(UPLOADS_DIR, f.filename), () => {}));
    return res.status(400).json({ error: 'Description is required' });
  }
  const post = {
    id: uid(),
    description,
    images: files.map((f) => ({
      url: '/uploads/' + encodeURIComponent(f.filename),
      name: f.originalname || f.filename
    })),
    createdAt: nowIso(),
    published: true
  };
  const posts = readJson('posts.json', []);
  posts.unshift(post);
  writeJson('posts.json', posts);
  res.status(201).json({ post });
});

app.delete('/api/admin/posts/:id', requireAdmin, (req, res) => {
  const posts = readJson('posts.json', []);
  const idx = posts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Post not found' });
  const [removed] = posts.splice(idx, 1);
  writeJson('posts.json', posts);
  // delete files
  (removed.images || []).forEach((img) => {
    const name = path.basename(decodeURIComponent((img.url || '').replace('/uploads/', '')));
    if (!name) return;
    fs.unlink(path.join(UPLOADS_DIR, name), () => {});
  });
  res.json({ ok: true });
});

// --- Slots ---
function normalizeSlot(slot) {
  return {
    id: slot.id || uid(),
    date: String(slot.date || '').slice(0, 10),
    time: String(slot.time || '').slice(0, 5),
    label: String(slot.label || '').trim(),
    available: slot.available !== false,
    createdAt: slot.createdAt || nowIso()
  };
}

app.get('/api/slots', (req, res) => {
  const availableOnly = req.query.available === '1' || req.query.available === 'true';
  let slots = readJson('slots.json', []).map(normalizeSlot);
  // hide past slots from public availability
  const today = new Date().toISOString().slice(0, 10);
  slots = slots.filter((s) => s.date >= today);
  if (availableOnly) slots = slots.filter((s) => s.available);
  slots.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  res.json({ slots });
});

app.get('/api/admin/slots', requireAdmin, (_req, res) => {
  const slots = readJson('slots.json', []).map(normalizeSlot)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  res.json({ slots });
});

app.post('/api/admin/slots', requireAdmin, (req, res) => {
  const { date, time, label, available } = req.body || {};
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Valid date is required' });
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return res.status(400).json({ error: 'Valid time is required' });
  const slot = normalizeSlot({ id: uid(), date, time, label: label || '', available: available !== false, createdAt: nowIso() });
  const slots = readJson('slots.json', []);
  // avoid duplicate
  if (slots.some((s) => s.date === slot.date && s.time === slot.time)) {
    return res.status(409).json({ error: 'This slot already exists' });
  }
  slots.push(slot);
  writeJson('slots.json', slots);
  res.status(201).json({ slot });
});

app.patch('/api/admin/slots/:id', requireAdmin, (req, res) => {
  const slots = readJson('slots.json', []).map(normalizeSlot);
  const slot = slots.find((s) => s.id === req.params.id);
  if (!slot) return res.status(404).json({ error: 'Slot not found' });
  if (typeof req.body.available === 'boolean') slot.available = req.body.available;
  if (typeof req.body.label === 'string') slot.label = req.body.label.trim();
  if (typeof req.body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date)) slot.date = req.body.date;
  if (typeof req.body.time === 'string' && /^\d{2}:\d{2}$/.test(req.body.time)) slot.time = req.body.time;
  writeJson('slots.json', slots);
  res.json({ slot });
});

app.delete('/api/admin/slots/:id', requireAdmin, (req, res) => {
  const slots = readJson('slots.json', []);
  const next = slots.filter((s) => s.id !== req.params.id);
  if (next.length === slots.length) return res.status(404).json({ error: 'Slot not found' });
  writeJson('slots.json', next);
  res.json({ ok: true });
});

// --- Bookings ---
async function sendWhatsAppMessage(text) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const to = process.env.WHATSAPP_TO;
  if (!token || !phoneNumberId || !to) {
    return { sent: false, reason: 'WhatsApp not configured (set WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TO)' };
  }
  const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text }
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { sent: false, reason: data?.error?.message || `WhatsApp API error ${response.status}`, data };
  }
  return { sent: true, data };
}

app.post('/api/bookings', async (req, res) => {
  const { name, phone, service, slotId, date, time, note } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const cleanService = String(service || '').trim();
  const cleanNote = String(note || '').trim();
  if (!cleanName) return res.status(400).json({ error: 'Name is required' });
  if (!cleanPhone) return res.status(400).json({ error: 'Phone number is required' });

  const slots = readJson('slots.json', []).map(normalizeSlot);
  let slot = null;
  if (slotId) slot = slots.find((s) => s.id === slotId);
  if (!slot && date && time) slot = slots.find((s) => s.date === date && s.time === time);
  if (slotId && !slot) return res.status(400).json({ error: 'Selected slot was not found' });
  if (slot && !slot.available) return res.status(409).json({ error: 'Selected slot is no longer available' });

  const booking = {
    id: uid(),
    name: cleanName,
    phone: cleanPhone,
    service: cleanService,
    note: cleanNote,
    slotId: slot ? slot.id : null,
    date: slot ? slot.date : String(date || '').slice(0, 10),
    time: slot ? slot.time : String(time || '').slice(0, 5),
    slotLabel: slot ? slot.label : '',
    status: 'confirmed',
    createdAt: nowIso(),
    whatsapp: { sent: false }
  };

  // mark slot unavailable
  if (slot) {
    slot.available = false;
    writeJson('slots.json', slots);
  }

  const message =
`New Drip Drops appointment booking
Name: ${booking.name}
Phone: ${booking.phone}
Service: ${booking.service || '-'}
Date: ${booking.date || '-'}
Time: ${booking.time || '-'}${booking.slotLabel ? ` (${booking.slotLabel})` : ''}
Note: ${booking.note || '-'}
Booking ID: ${booking.id}`;

  try {
    booking.whatsapp = await sendWhatsAppMessage(message);
  } catch (err) {
    booking.whatsapp = { sent: false, reason: err.message || 'WhatsApp send failed' };
  }

  const bookings = readJson('bookings.json', []);
  bookings.unshift(booking);
  writeJson('bookings.json', bookings);

  res.status(201).json({
    ok: true,
    booking: { id: booking.id, date: booking.date, time: booking.time, status: booking.status },
    whatsapp: booking.whatsapp
  });
});

app.get('/api/admin/bookings', requireAdmin, (_req, res) => {
  const bookings = readJson('bookings.json', [])
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  res.json({ bookings });
});

// --- Static files ---
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1d' }));
app.use(express.static(ROOT, { extensions: ['html'] }));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(400).json({ error: err.message || 'Request failed' });
});

app.listen(PORT, () => {
  console.log(`Drip Drops server running at http://localhost:${PORT}`);
  console.log(`Admin panel: http://localhost:${PORT}/admin.html`);
});
