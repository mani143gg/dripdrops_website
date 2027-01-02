// Drip Drops backend microservice — Cloudflare Worker + D1 (no R2; uploads stored as D1 BLOBs)
// Serves the same /api/... contract as the local Node server.js so the static
// site (hosted on Vercel or GitHub Pages) can point at window.DRIPDROPS_CONFIG.API_BASE.

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (err) {
      return json({ error: err.message || 'Internal error' }, 500, cors(request, env));
    }
  }
};

// ---------- Helpers ----------
function cors(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const allowOrigin = !origin ? ''
    : (!allowed.length || allowed.includes(origin) ? origin : '');
  const h = { Vary: 'Origin' };
  if (allowOrigin) {
    h['Access-Control-Allow-Origin'] = allowOrigin;
    h['Access-Control-Allow-Credentials'] = 'true';
  }
  h['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
  h['Access-Control-Allow-Headers'] = 'Content-Type, x-hub-signature-256';
  return h;
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers)
  });
}
function uid() {
  return Date.now().toString(36) + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 8);
}
function nowIso() { return new Date().toISOString(); }
function todayIst() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}
function normalizePhone(v) { return String(v || '').replace(/\D/g, ''); }
function safeJson(str, fallback) {
  try { return JSON.parse(str); } catch { return fallback; }
}
function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const buf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function parseCookies(request) {
  const out = {};
  (request.headers.get('Cookie') || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i === -1) return;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
async function sessionToken(request, env) {
  const signed = parseCookies(request).dd_admin || '';
  const dot = signed.lastIndexOf('.');
  if (dot === -1) return null;
  const token = signed.slice(0, dot);
  const expected = await hmacHex(env.SESSION_SECRET || 'dripdrops-session-secret', token);
  if (signed.slice(dot + 1) !== expected) return null;
  const row = await env.DB.prepare('SELECT token FROM sessions WHERE token = ?').bind(token).first();
  return row ? token : null;
}
function setSessionCookie(response, signed, request, env) {
  const isHttps = (request.url.startsWith('https://')) || (request.headers.get('X-Forwarded-Proto') === 'https');
  const sameSite = env.ALLOWED_ORIGINS ? 'None' : 'Lax';
  const secure = isHttps || sameSite === 'None' ? '; Secure' : '';
  response.headers.append('Set-Cookie', `dd_admin=${encodeURIComponent(signed)}; HttpOnly; Path=/; SameSite=${sameSite}${secure}; Max-Age=43200`);
  return response;
}
function clearSessionCookie(response, request, env) {
  const sameSite = env.ALLOWED_ORIGINS ? 'None' : 'Lax';
  response.headers.append('Set-Cookie', `dd_admin=; HttpOnly; Path=/; SameSite=${sameSite}; Max-Age=0`);
  return response;
}
async function requireAdmin(request, env, h) {
  const token = await sessionToken(request, env);
  if (!token) return { error: json({ error: 'Unauthorized' }, 401, h) };
  return { token };
}

// ---------- Data helpers ----------
async function getAdmins(env) {
  const [admins, dates] = await Promise.all([
    env.DB.prepare('SELECT id, name, phone FROM admins ORDER BY id').all(),
    env.DB.prepare('SELECT admin_id, date FROM admin_unavailable_dates ORDER BY date').all()
  ]);
  return (admins.results || []).map((a) => ({
    id: a.id,
    name: a.name,
    phone: a.phone || normalizePhone(env[a.id === 'admin-1' ? 'ADMIN_1_PHONE' : 'ADMIN_2_PHONE']),
    unavailableDates: (dates.results || []).filter((d) => d.admin_id === a.id).map((d) => d.date)
  }));
}
async function setAdminAvailability(env, adminId, date, available) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new Error('Valid date (YYYY-MM-DD) is required');
  const admin = await env.DB.prepare('SELECT id FROM admins WHERE id = ?').bind(adminId).first();
  if (!admin) throw new Error('Admin not found');
  if (available) {
    await env.DB.prepare('DELETE FROM admin_unavailable_dates WHERE admin_id = ? AND date = ?').bind(adminId, date).run();
  } else {
    await env.DB.prepare('INSERT OR IGNORE INTO admin_unavailable_dates (admin_id, date) VALUES (?, ?)').bind(adminId, date).run();
  }
  return (await getAdmins(env)).find((a) => a.id === adminId);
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
function normalizeSlot(row) {
  return {
    id: row.id,
    date: row.date,
    time: row.time,
    label: row.label || '',
    adminId: ['admin-1', 'admin-2'].includes(row.admin_id) ? row.admin_id : '',
    available: row.available === 1 || row.available === true,
    createdAt: row.created_at
  };
}
async function getSlots(env) {
  const res = await env.DB.prepare('SELECT * FROM slots ORDER BY date, time').all();
  return (res.results || []).map(normalizeSlot);
}

async function sendWhatsApp(env, to, text) {
  const token = env.WHATSAPP_TOKEN;
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId || !to) return { sent: false, reason: 'WhatsApp not configured' };
  const response = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: String(to), type: 'text', text: { body: text } })
  });
  const data = await response.json().catch(() => ({}));
  return response.ok ? { sent: true, data } : { sent: false, reason: data?.error?.message || `WhatsApp API error ${response.status}`, data };
}

// ---------- Router ----------
async function handle(request, env) {
  const h = cors(request, env);
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: h });

  // WhatsApp webhook (verification + signature checked before JSON parsing)
  if (path === '/webhook/whatsapp') {
    if (method === 'GET') {
      if (env.WHATSAPP_VERIFY_TOKEN && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === env.WHATSAPP_VERIFY_TOKEN) {
        return new Response(url.searchParams.get('hub.challenge') || '', { status: 200, headers: h });
      }
      return json({ error: 'Verification failed' }, 403, h);
    }
    if (method === 'POST') {
      const raw = await request.text();
      if (env.WHATSAPP_APP_SECRET) {
        const sig = request.headers.get('x-hub-signature-256') || '';
        const expected = 'sha256=' + await hmacHex(env.WHATSAPP_APP_SECRET, raw);
        if (sig !== expected) return json({ error: 'Invalid webhook signature' }, 403, h);
      }
      const payload = safeJson(raw, {});
      const admins = await getAdmins(env);
      const unavailableKeyword = (env.ADMIN_UNAVAILABLE_TEXT || 'UNAVAILABLE').trim().toUpperCase();
      const availableKeyword = (env.ADMIN_AVAILABLE_TEXT || 'AVAILABLE').trim().toUpperCase();
      const events = [];
      for (const entry of payload.entry || []) {
        for (const change of entry.changes || []) {
          for (const m of (change.value && change.value.messages) || []) {
            if (m.type !== 'text' || !m.from || !m.text || !m.text.body) continue;
            const from = normalizePhone(m.from);
            const admin = admins.find((a) => a.phone && (a.phone === from || a.phone.endsWith(from) || from.endsWith(a.phone)));
            if (!admin) continue;
            const body = String(m.text.body).trim().replace(/\s+/g, ' ').toUpperCase();
            const parts = body.split(' ');
            const keyword = parts[0];
            const date = parts[1] && /^\d{4}-\d{2}-\d{2}$/.test(parts[1]) ? parts[1] : todayIst();
            if (keyword === unavailableKeyword || body === unavailableKeyword) {
              await setAdminAvailability(env, admin.id, date, false);
              await sendWhatsApp(env, from, `${admin.name} marked unavailable for ${date}. Online slots adjusted.`);
              events.push({ adminId: admin.id, date, available: false });
            } else if (keyword === availableKeyword || body === availableKeyword) {
              await setAdminAvailability(env, admin.id, date, true);
              await sendWhatsApp(env, from, `${admin.name} marked available for ${date}. Online slots updated.`);
              events.push({ adminId: admin.id, date, available: true });
            }
          }
        }
      }
      return json({ ok: true, events }, 200, h);
    }
  }

  // Uploaded post images stored in D1 (no R2)
  if (path.startsWith('/uploads/') && method === 'GET') {
    const key = decodeURIComponent(path.slice('/uploads/'.length));
    const row = await env.DB.prepare('SELECT content_type, data FROM uploads WHERE key = ?').bind(key).first();
    if (!row) return json({ error: 'Not found' }, 404, h);
    const headers = Object.assign({}, h, { 'Content-Type': row.content_type || 'application/octet-stream', 'Cache-Control': 'public, max-age=86400' });
    return new Response(row.data, { status: 200, headers });
  }

  // Auth
  if (path === '/api/admin/login' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    if (!body.password || body.password !== env.ADMIN_PASSWORD) return json({ error: 'Invalid password' }, 401, h);
    const token = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO sessions (token, created_at) VALUES (?, ?)').bind(token, nowIso()).run();
    const signed = token + '.' + await hmacHex(env.SESSION_SECRET || 'dripdrops-session-secret', token);
    return setSessionCookie(json({ ok: true }, 200, h), signed, request, env);
  }
  if (path === '/api/admin/logout' && method === 'POST') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(auth.token).run();
    return clearSessionCookie(json({ ok: true }, 200, h), request, env);
  }
  if (path === '/api/admin/me' && method === 'GET') {
    return json({ authenticated: !!(await sessionToken(request, env)) }, 200, h);
  }

  // Admin availability
  if (path === '/api/availability' && method === 'GET') {
    const admins = await getAdmins(env);
    return json({
      admins: admins.map((a) => ({ id: a.id, name: a.name, unavailableDates: a.unavailableDates })),
      keywords: { unavailable: env.ADMIN_UNAVAILABLE_TEXT || 'UNAVAILABLE', available: env.ADMIN_AVAILABLE_TEXT || 'AVAILABLE' },
      today: todayIst()
    }, 200, h);
  }
  let m = path.match(/^\/api\/admin\/admins\/([^/]+)\/availability$/);
  if (m && method === 'POST') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    const body = await request.json().catch(() => ({}));
    try {
      const admin = await setAdminAvailability(env, m[1], body.date || todayIst(), body.available !== false);
      return json({ admin }, 200, h);
    } catch (err) { return json({ error: err.message }, 400, h); }
  }
  if (path === '/api/admin/admins' && method === 'GET') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    return json({
      admins: await getAdmins(env),
      keywords: { unavailable: env.ADMIN_UNAVAILABLE_TEXT || 'UNAVAILABLE', available: env.ADMIN_AVAILABLE_TEXT || 'AVAILABLE' },
      today: todayIst()
    }, 200, h);
  }

  // Calendar
  if (path === '/api/calendar' && method === 'GET') {
    const today = todayIst();
    const from = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('from') || '') && url.searchParams.get('from') >= today ? url.searchParams.get('from') : today;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('to') || '') ? url.searchParams.get('to') : addDays(from, 90);
    const admins = await getAdmins(env);
    const slots = await getSlots(env);
    const days = [];
    for (let date = from; date <= to && days.length < 366; date = addDays(date, 1)) {
      const daySlots = slots.filter((s) => s.date === date).map((s) => enrichSlot(s, admins));
      const bookable = daySlots.filter((s) => s.available && !s.adminUnavailable);
      const blockedAdmins = admins.filter((a) => a.unavailableDates.includes(date)).map((a) => a.name);
      let status = 'empty';
      if (bookable.length) status = 'available';
      else if (blockedAdmins.length === admins.length || daySlots.some((s) => s.adminUnavailable)) status = 'blocked';
      else if (daySlots.length > 0) status = 'booked';
      days.push({
        date, status, bookableCount: bookable.length, blockedAdmins,
        reason: blockedAdmins.length === admins.length ? 'Admins unavailable'
          : (blockedAdmins.length ? blockedAdmins.join(', ') + ' unavailable' : (bookable.length ? '' : (daySlots.length ? 'Fully booked' : 'No slots')))
      });
    }
    return json({ today, from, to, days, admins: admins.map((a) => ({ id: a.id, name: a.name, unavailableDates: a.unavailableDates })) }, 200, h);
  }

  // Posts
  if (path === '/api/posts' && method === 'GET') {
    const res = await env.DB.prepare('SELECT * FROM posts ORDER BY created_at DESC').all();
    const posts = (res.results || []).filter((p) => p.published === 1).map((p) => ({
      id: p.id, description: p.description, images: safeJson(p.images_json, []), createdAt: p.created_at, published: true
    }));
    return json({ posts }, 200, h);
  }
  if (path === '/api/admin/posts' && method === 'GET') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    const res = await env.DB.prepare('SELECT * FROM posts ORDER BY created_at DESC').all();
    return json({ posts: (res.results || []).map((p) => ({
      id: p.id, description: p.description, images: safeJson(p.images_json, []), createdAt: p.created_at, published: p.published === 1
    })) }, 200, h);
  }
  if (path === '/api/admin/posts' && method === 'POST') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    const form = await request.formData();
    const description = String(form.get('description') || '').trim();
    const files = form.getAll('images').filter((f) => f && typeof f.arrayBuffer === 'function' && /^image\//i.test(f.type));
    if (!files.length) return json({ error: 'At least one image is required' }, 400, h);
    if (!description) return json({ error: 'Description is required' }, 400, h);
    const images = [];
    for (const file of files.slice(0, 10)) {
      if (file.size > 2 * 1024 * 1024) return json({ error: `Image "${file.name}" is too large. Please use images under 2 MB.` }, 400, h);
      const ext = (file.name.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0].toLowerCase().replace(/[^a-z0-9.]/g, '');
      const key = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
      const bytes = new Uint8Array(await file.arrayBuffer());
      await env.DB.prepare('INSERT INTO uploads (key, content_type, data, created_at) VALUES (?, ?, ?, ?)')
        .bind(key, file.type || 'application/octet-stream', bytes, nowIso()).run();
      images.push({ url: '/uploads/' + encodeURIComponent(key), name: file.name || key });
    }
    const post = { id: uid(), description, images, createdAt: nowIso(), published: true };
    await env.DB.prepare('INSERT INTO posts (id, description, images_json, published, created_at) VALUES (?, ?, ?, 1, ?)')
      .bind(post.id, post.description, JSON.stringify(post.images), post.createdAt).run();
    return json({ post }, 201, h);
  }
  m = path.match(/^\/api\/admin\/posts\/([^/]+)$/);
  if (m && method === 'DELETE') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    const row = await env.DB.prepare('SELECT * FROM posts WHERE id = ?').bind(m[1]).first();
    if (!row) return json({ error: 'Post not found' }, 404, h);
    await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(m[1]).run();
    for (const img of safeJson(row.images_json, [])) {
      const key = pathToFileKey(img.url);
      if (key) await env.DB.prepare('DELETE FROM uploads WHERE key = ?').bind(key).run();
    }
    return json({ ok: true }, 200, h);
  }
  function pathToFileKey(url) {
    try { return decodeURIComponent(String(url).replace('/uploads/', '')); } catch { return ''; }
  }

  // Slots
  if (path === '/api/slots' && method === 'GET') {
    const availableOnly = url.searchParams.get('available') === '1' || url.searchParams.get('available') === 'true';
    const admins = await getAdmins(env);
    const today = todayIst();
    let slots = (await getSlots(env)).filter((s) => s.date >= today).map((s) => enrichSlot(s, admins));
    if (availableOnly) slots = slots.filter((s) => s.available && !s.adminUnavailable);
    return json({ slots, admins: admins.map((a) => ({ id: a.id, name: a.name, unavailableDates: a.unavailableDates })), today }, 200, h);
  }
  if (path === '/api/admin/slots' && method === 'GET') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    const admins = await getAdmins(env);
    return json({ slots: (await getSlots(env)).map((s) => enrichSlot(s, admins)), admins }, 200, h);
  }
  if (path === '/api/admin/slots' && method === 'POST') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    const body = await request.json().catch(() => ({}));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date || '')) return json({ error: 'Valid date is required' }, 400, h);
    if (!/^\d{2}:\d{2}$/.test(body.time || '')) return json({ error: 'Valid time is required' }, 400, h);
    const existing = await env.DB.prepare('SELECT id FROM slots WHERE date = ? AND time = ?').bind(body.date, body.time).first();
    if (existing) return json({ error: 'This slot already exists' }, 409, h);
    const slot = {
      id: uid(), date: body.date, time: body.time, label: String(body.label || '').trim(),
      adminId: ['admin-1', 'admin-2'].includes(body.adminId) ? body.adminId : '',
      available: body.available !== false, createdAt: nowIso()
    };
    await env.DB.prepare('INSERT INTO slots (id, date, time, label, admin_id, available, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(slot.id, slot.date, slot.time, slot.label, slot.adminId, slot.available ? 1 : 0, slot.createdAt).run();
    return json({ slot: enrichSlot(slot, await getAdmins(env)) }, 201, h);
  }
  m = path.match(/^\/api\/admin\/slots\/([^/]+)$/);
  if (m && (method === 'PATCH' || method === 'DELETE')) {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    const row = await env.DB.prepare('SELECT * FROM slots WHERE id = ?').bind(m[1]).first();
    if (!row) return json({ error: 'Slot not found' }, 404, h);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM slots WHERE id = ?').bind(m[1]).run();
      return json({ ok: true }, 200, h);
    }
    const body = await request.json().catch(() => ({}));
    const slot = normalizeSlot(row);
    if (typeof body.available === 'boolean') slot.available = body.available;
    if (typeof body.label === 'string') slot.label = body.label.trim();
    if (typeof body.adminId === 'string') slot.adminId = ['admin-1', 'admin-2'].includes(body.adminId) ? body.adminId : '';
    if (typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) slot.date = body.date;
    if (typeof body.time === 'string' && /^\d{2}:\d{2}$/.test(body.time)) slot.time = body.time;
    await env.DB.prepare('UPDATE slots SET date = ?, time = ?, label = ?, admin_id = ?, available = ? WHERE id = ?')
      .bind(slot.date, slot.time, slot.label, slot.adminId, slot.available ? 1 : 0, slot.id).run();
    return json({ slot: enrichSlot(slot, await getAdmins(env)) }, 200, h);
  }

  // Bookings
  if (path === '/api/bookings' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const cleanName = String(body.name || '').trim();
    const cleanPhone = String(body.phone || '').trim();
    if (!cleanName) return json({ error: 'Name is required' }, 400, h);
    if (!cleanPhone) return json({ error: 'Phone number is required' }, 400, h);
    const admins = await getAdmins(env);
    const slots = await getSlots(env);
    let slot = null;
    if (body.slotId) slot = slots.find((s) => s.id === body.slotId);
    if (!slot && body.date && body.time) slot = slots.find((s) => s.date === body.date && s.time === body.time);
    if (body.slotId && !slot) return json({ error: 'Selected slot was not found' }, 400, h);
    if (slot && !slot.available) return json({ error: 'Selected slot is no longer available' }, 409, h);
    if (slot && isSlotBlockedByAdmin(slot, admins)) return json({ error: 'No admin is available for this date. Please choose another slot.' }, 409, h);
    const assignedAdmin = slot && slot.adminId ? admins.find((a) => a.id === slot.adminId) : admins.find((a) => !a.unavailableDates.includes(slot ? slot.date : todayIst()));
    const booking = {
      id: uid(), name: cleanName, phone: cleanPhone,
      service: String(body.service || '').trim(), note: String(body.note || '').trim(),
      slotId: slot ? slot.id : null,
      date: slot ? slot.date : String(body.date || '').slice(0, 10),
      time: slot ? slot.time : String(body.time || '').slice(0, 5),
      slotLabel: slot ? slot.label : '',
      adminId: assignedAdmin ? assignedAdmin.id : '',
      adminName: assignedAdmin ? assignedAdmin.name : '',
      status: 'confirmed', createdAt: nowIso(), whatsapp: { sent: false }
    };
    if (slot) {
      await env.DB.prepare('UPDATE slots SET available = 0 WHERE id = ?').bind(slot.id).run();
    }
    const message = `New Drip Drops appointment booking\nName: ${booking.name}\nPhone: ${booking.phone}\nService: ${booking.service || '-'}\nDate: ${booking.date || '-'}\nTime: ${booking.time || '-'}${booking.slotLabel ? ` (${booking.slotLabel})` : ''}\nAssigned admin: ${booking.adminName || '-'}\nNote: ${booking.note || '-'}\nBooking ID: ${booking.id}`;
    try { booking.whatsapp = await sendWhatsApp(env, env.WHATSAPP_TO, message); }
    catch (err) { booking.whatsapp = { sent: false, reason: err.message || 'WhatsApp send failed' }; }
    await env.DB.prepare(`INSERT INTO bookings (id, name, phone, service, note, slot_id, date, time, slot_label, admin_id, admin_name, status, whatsapp_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(booking.id, booking.name, booking.phone, booking.service, booking.note, booking.slotId, booking.date, booking.time, booking.slotLabel, booking.adminId, booking.adminName, booking.status, JSON.stringify(booking.whatsapp), booking.createdAt).run();
    return json({ ok: true, booking: { id: booking.id, date: booking.date, time: booking.time, status: booking.status, adminName: booking.adminName }, whatsapp: booking.whatsapp }, 201, h);
  }
  if (path === '/api/admin/bookings' && method === 'GET') {
    const auth = await requireAdmin(request, env, h);
    if (auth.error) return auth.error;
    const res = await env.DB.prepare('SELECT * FROM bookings ORDER BY created_at DESC').all();
    return json({ bookings: (res.results || []).map((b) => ({
      id: b.id, name: b.name, phone: b.phone, service: b.service, note: b.note,
      slotId: b.slot_id, date: b.date, time: b.time, slotLabel: b.slot_label,
      adminId: b.admin_id, adminName: b.admin_name, status: b.status,
      whatsapp: safeJson(b.whatsapp_json, { sent: false }), createdAt: b.created_at
    })) }, 200, h);
  }

  return json({ error: 'Not found' }, 404, h);
}
