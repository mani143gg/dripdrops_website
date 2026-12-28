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
const UNAVAILABLE_TEXT = (process.env.ADMIN_UNAVAILABLE_TEXT || 'UNAVAILABLE').trim().toUpperCase();
const AVAILABLE_TEXT = (process.env.ADMIN_AVAILABLE_TEXT || 'AVAILABLE').trim().toUpperCase();
const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || '';
const APP_SECRET = process.env.WHATSAPP_APP_SECRET || '';

for (const dir of [DATA_DIR, UPLOADS_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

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
function todayIst() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}
function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '');
}

function adminConfig() {
  return [
    {
      id: 'admin-1',
      name: process.env.ADMIN_1_NAME || 'Admin 1',
      phone: normalizePhone(process.env.ADMIN_1_PHONE)
    },
    {
      id: 'admin-2',
      name: process.env.ADMIN_2_NAME || 'Admin 2',
      phone: normalizePhone(process.env.ADMIN_2_PHONE)
    }
  ];
}
function getAdmins() {
  const stored = readJson('admins.json', []);
  return adminConfig().map((cfg) => {
    const existing = stored.find((a) => a.id === cfg.id) || {};
    return {
      id: cfg.id,
      name: existing.name || cfg.name,
      phone: existing.phone || cfg.phone,
      unavailableDates: Array.from(new Set(Array.isArray(existing.unavailableDates) ? existing.unavailableDates : [])).sort()
    };
  });
}
function saveAdmins(admins) {
  const cfg = adminConfig();
  writeJson('admins.json', admins.map((a) => ({
    id: a.id,
    name: a.name,
    phone: a.phone || cfg.find((c) => c.id === a.id).phone || '',
    unavailableDates: Array.from(new Set(a.unavailableDates || [])).sort()
  })));
}
function setAdminAvailability(adminId, date, available) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) {
    throw new Error('Valid date (YYYY-MM-DD) is required');
  }
  const admins = getAdmins();
  const admin = admins.find((a) => a.id === adminId);
  if (!admin) throw new Error('Admin not found');
  admin.unavailableDates = available
    ? admin.unavailableDates.filter((d) => d !== date)
    : Array.from(new Set(admin.unavailableDates.concat(date))).sort();
  saveAdmins(admins);
  return admin;
}
function isSlotBlockedByAdmin(slot, admins) {
  if (slot.adminId) {
    const admin = admins.find((a) => a.id === slot.adminId);
    return !admin || admin.unavailableDates.includes(slot.date);
  }
  return !admins.some((a) => !a.unavailableDates.includes(slot.date));
}
function enrichSlot(slot, admins) {
  const admin = admins.find((a) => a.id === slot.adminId);
  return Object.assign({}, slot, {
    adminName: admin ? admin.name : 'Any available admin',
    adminUnavailable: isSlotBlockedByAdmin(slot, admins)
  });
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

const sessions = new Map();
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
  const token = verifySigned(parseCookies(req).dd_admin);
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  req.adminToken = token;
  next();
}

// --- WhatsApp Cloud API webhook (registered before JSON body parser for signature verification) ---
function sendWhatsAppTo(to, text) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId || !to) {
    return Promise.resolve({ sent: false, reason: 'WhatsApp not configured' });
  }
  const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;
  return fetch(url, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: String(to), type: 'text', text: { body: text } })
  }).then((r) => r.json().then((data) => ({ sent: r.ok, status: r.status, data })))
    .catch((err) => ({ sent: false, reason: err.message }));
}

function sendWhatsAppMessage(text) {
  const to = process.env.WHATSAPP_TO;
  if (!to) return Promise.resolve({ sent: false, reason: 'WhatsApp not configured (set WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TO)' });
  return sendWhatsAppTo(to, text).then((r) => r.sent ? { sent: true, data: r.data } : { sent: false, reason: r.data?.error?.message || r.reason || 'WhatsApp send failed', data: r.data });
}

app.get('/webhook/whatsapp', (req, res) => {
  if (VERIFY_TOKEN && req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === VERIFY_TOKEN) {
    return res.status(200).send(req.query['hub.challenge'] || '');
  }
  res.status(403).send('Verification failed');
});

app.post('/webhook/whatsapp', express.raw({ type: '*/*' }), (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
  if (APP_SECRET) {
    const sig = req.get('x-hub-signature-256') || '';
    const expected = 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(raw).digest('hex');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ error: 'Invalid webhook signature' });
    }
  }
  let payload;
  try { payload = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }

  const events = [];
  const entries = (payload && payload.entry) || [];
  entries.forEach((entry) => {
    ((entry && entry.changes) || []).forEach((change) => {
      const msgs = (((change || {}).value || {}).messages) || [];
      msgs.forEach((m) => {
        if (m.type !== 'text' || !m.from || !(m.text && m.text.body)) return;
        const from = normalizePhone(m.from);
        const admins = getAdmins();
        const admin = admins.find((a) => a.phone && (a.phone === from || a.phone.endsWith(from) || from.endsWith(a.phone)));
        if (!admin) return;
        const body = String(m.text.body).trim().replace(/\s+/g, ' ').toUpperCase();
        const parts = body.split(' ');
        const keyword = parts[0];
        const datePart = parts[1] && /^\d{4}-\d{2}-\d{2}$/.test(parts[1]) ? parts[1] : todayIst();
        if (keyword === UNAVAILABLE_TEXT || body === UNAVAILABLE_TEXT) {
          setAdminAvailability(admin.id, datePart, false);
          const reply = `${admin.name} marked unavailable for ${datePart}. Online slots adjusted.`;
          sendWhatsAppTo(from, reply);
          events.push({ adminId: admin.id, date: datePart, available: false });
        } else if (keyword === AVAILABLE_TEXT || body === AVAILABLE_TEXT) {
          setAdminAvailability(admin.id, datePart, true);
          const reply = `${admin.name} marked available for ${datePart}. Online slots updated.`;
          sendWhatsAppTo(from, reply);
          events.push({ adminId: admin.id, date: datePart, available: true });
        }
      });
    });
  });
  if (events.length) console.log('WhatsApp admin availability updates:', events);
  res.json({ ok: true, events });
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// --- Auth ---
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body || {};
  if (!password || password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Invalid password' });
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
  res.json({ authenticated: !!verifySigned(parseCookies(req).dd_admin) });
});

// --- Admin availability ---
app.get('/api/availability', (_req, res) => {
  res.json({
    admins: getAdmins().map((a) => ({ id: a.id, name: a.name, unavailableDates: a.unavailableDates })),
    keywords: { unavailable: UNAVAILABLE_TEXT, available: AVAILABLE_TEXT },
    today: todayIst()
  });
});

// Calendar view for customers: dates with bookable slots, and disabled dates when admins block them.
app.get('/api/calendar', (req, res) => {
  const today = todayIst();
  function addDays(iso, n) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') && req.query.from >= today ? req.query.from : today;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : addDays(from, 90);
  const admins = getAdmins();
  const slots = readJson('slots.json', []).map(normalizeSlot);
  const days = [];
  for (let date = from; date <= to && days.length < 366; date = addDays(date, 1)) {
    const daySlots = slots.filter((s) => s.date === date).map((s) => enrichSlot(s, admins));
    const bookable = daySlots.filter((s) => s.available && !s.adminUnavailable);
    const blockedAdminNames = admins.filter((a) => a.unavailableDates.includes(date)).map((a) => a.name);
    let status = 'empty';
    if (bookable.length) {
      status = 'available';
    } else if (blockedAdminNames.length === admins.length || daySlots.some((s) => s.adminUnavailable)) {
      status = 'blocked'; // admin-marked unavailable
    } else if (daySlots.length > 0) {
      status = 'booked'; // slots exist but all booked
    } else {
      status = 'empty'; // no slots configured
    }
    days.push({
      date,
      status,
      bookableCount: bookable.length,
      blockedAdmins: blockedAdminNames,
      reason: blockedAdminNames.length === admins.length ? 'Admins unavailable'
        : (blockedAdminNames.length ? blockedAdminNames.join(', ') + ' unavailable' : (bookable.length ? '' : (daySlots.length ? 'Fully booked' : 'No slots')))
    });
  }
  res.json({
    today,
    from,
    to,
    days,
    admins: admins.map((a) => ({ id: a.id, name: a.name, unavailableDates: a.unavailableDates }))
  });
});

app.get('/api/admin/admins', requireAdmin, (_req, res) => {
  res.json({
    admins: getAdmins(),
    keywords: { unavailable: UNAVAILABLE_TEXT, available: AVAILABLE_TEXT },
    today: todayIst()
  });
});

app.post('/api/admin/admins/:id/availability', requireAdmin, (req, res) => {
  try {
    const date = req.body && req.body.date ? req.body.date : todayIst();
    const available = req.body && typeof req.body.available === 'boolean' ? req.body.available : true;
    const admin = setAdminAvailability(req.params.id, date, available);
    res.json({ admin });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- Posts ---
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

app.post('/api/admin/posts', requireAdmin, upload.array('images', 10), (req, res) => {
  const description = String((req.body && req.body.description) || '').trim();
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'At least one image is required' });
  if (!description) {
    files.forEach((f) => fs.unlink(path.join(UPLOADS_DIR, f.filename), () => {}));
    return res.status(400).json({ error: 'Description is required' });
  }
  const post = {
    id: uid(),
    description,
    images: files.map((f) => ({ url: '/uploads/' + encodeURIComponent(f.filename), name: f.originalname || f.filename })),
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
    adminId: ['admin-1', 'admin-2'].includes(slot.adminId) ? slot.adminId : '',
    available: slot.available !== false,
    createdAt: slot.createdAt || nowIso()
  };
}

app.get('/api/slots', (req, res) => {
  const availableOnly = req.query.available === '1' || req.query.available === 'true';
  const admins = getAdmins();
  const today = todayIst();
  let slots = readJson('slots.json', []).map(normalizeSlot)
    .filter((s) => s.date >= today)
    .map((s) => enrichSlot(s, admins))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  if (availableOnly) slots = slots.filter((s) => s.available && !s.adminUnavailable);
  res.json({
    slots,
    admins: admins.map((a) => ({ id: a.id, name: a.name, unavailableDates: a.unavailableDates })),
    today
  });
});

app.get('/api/admin/slots', requireAdmin, (_req, res) => {
  const admins = getAdmins();
  const slots = readJson('slots.json', []).map(normalizeSlot)
    .map((s) => enrichSlot(s, admins))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  res.json({ slots, admins });
});

app.post('/api/admin/slots', requireAdmin, (req, res) => {
  const { date, time, label, available, adminId } = req.body || {};
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Valid date is required' });
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return res.status(400).json({ error: 'Valid time is required' });
  const slot = normalizeSlot({ id: uid(), date, time, label: label || '', adminId: adminId || '', available: available !== false, createdAt: nowIso() });
  const slots = readJson('slots.json', []);
  if (slots.some((s) => s.date === slot.date && s.time === slot.time)) {
    return res.status(409).json({ error: 'This slot already exists' });
  }
  slots.push(slot);
  writeJson('slots.json', slots);
  res.status(201).json({ slot: enrichSlot(slot, getAdmins()) });
});

app.patch('/api/admin/slots/:id', requireAdmin, (req, res) => {
  const slots = readJson('slots.json', []).map(normalizeSlot);
  const slot = slots.find((s) => s.id === req.params.id);
  if (!slot) return res.status(404).json({ error: 'Slot not found' });
  if (typeof req.body.available === 'boolean') slot.available = req.body.available;
  if (typeof req.body.label === 'string') slot.label = req.body.label.trim();
  if (typeof req.body.adminId === 'string') slot.adminId = ['admin-1', 'admin-2'].includes(req.body.adminId) ? req.body.adminId : '';
  if (typeof req.body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date)) slot.date = req.body.date;
  if (typeof req.body.time === 'string' && /^\d{2}:\d{2}$/.test(req.body.time)) slot.time = req.body.time;
  writeJson('slots.json', slots);
  res.json({ slot: enrichSlot(slot, getAdmins()) });
});

app.delete('/api/admin/slots/:id', requireAdmin, (req, res) => {
  const slots = readJson('slots.json', []);
  const next = slots.filter((s) => s.id !== req.params.id);
  if (next.length === slots.length) return res.status(404).json({ error: 'Slot not found' });
  writeJson('slots.json', next);
  res.json({ ok: true });
});

// --- Bookings ---
app.post('/api/bookings', async (req, res) => {
  const { name, phone, service, slotId, date, time, note } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const cleanService = String(service || '').trim();
  const cleanNote = String(note || '').trim();
  if (!cleanName) return res.status(400).json({ error: 'Name is required' });
  if (!cleanPhone) return res.status(400).json({ error: 'Phone number is required' });

  const admins = getAdmins();
  const slots = readJson('slots.json', []).map(normalizeSlot);
  let slot = null;
  if (slotId) slot = slots.find((s) => s.id === slotId);
  if (!slot && date && time) slot = slots.find((s) => s.date === date && s.time === time);
  if (slotId && !slot) return res.status(400).json({ error: 'Selected slot was not found' });
  if (slot && !slot.available) return res.status(409).json({ error: 'Selected slot is no longer available' });
  if (slot && isSlotBlockedByAdmin(slot, admins)) {
    return res.status(409).json({ error: 'No admin is available for this date. Please choose another slot.' });
  }

  const assignedAdmin = slot && slot.adminId ? admins.find((a) => a.id === slot.adminId) : admins.find((a) => !a.unavailableDates.includes(slot ? slot.date : todayIst()));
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
    adminId: assignedAdmin ? assignedAdmin.id : '',
    adminName: assignedAdmin ? assignedAdmin.name : '',
    status: 'confirmed',
    createdAt: nowIso(),
    whatsapp: { sent: false }
  };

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
Assigned admin: ${booking.adminName || '-'}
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
    booking: { id: booking.id, date: booking.date, time: booking.time, status: booking.status, adminName: booking.adminName },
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
  console.log(`WhatsApp webhook: POST/GET /webhook/whatsapp`);
});
