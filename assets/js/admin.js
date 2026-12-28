(function () {
  'use strict';

  var $ = function (sel) { return document.querySelector(sel); };
  var loginSection = $('#loginSection');
  var dashboard = $('#dashboard');
  var logoutBtn = $('#logoutBtn');

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  var API_BASE = (window.DRIPDROPS_CONFIG && window.DRIPDROPS_CONFIG.API_BASE) || '';
  async function api(url, options) {
    var opts = options || {};
    var res = await fetch(API_BASE + url, Object.assign({}, opts, {
      credentials: opts.credentials || 'include',
      headers: Object.assign({}, opts.headers || {})
    }));
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
    return data;
  }
  function fmtDate(s) {
    if (!s) return '-';
    var d = new Date(s);
    return isNaN(d.getTime()) ? String(s).slice(0, 10) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function showLogin() {
    loginSection.style.display = '';
    dashboard.style.display = 'none';
    logoutBtn.style.display = 'none';
  }
  function showDashboard() {
    loginSection.style.display = 'none';
    dashboard.style.display = '';
    logoutBtn.style.display = '';
    loadAdmins();
    loadPosts();
    loadSlots();
    loadBookings();
  }

  // --- Login ---
  $('#loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var msg = $('#loginMessage');
    msg.textContent = 'Signing in...';
    try {
      await api('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: e.target.password.value })
      });
      e.target.reset();
      msg.textContent = '';
      showDashboard();
    } catch (err) {
      msg.textContent = err.message;
    }
  });
  logoutBtn.addEventListener('click', async function () {
    try { await api('/api/admin/logout', { method: 'POST' }); } catch (_) {}
    showLogin();
  });

  // --- Posts ---
  var preview = $('#postPreview');
  $('#postImages').addEventListener('change', function () {
    preview.innerHTML = '';
    Array.prototype.forEach.call(this.files || [], function (file) {
      if (!/^image\//.test(file.type)) return;
      var img = document.createElement('img');
      img.src = URL.createObjectURL(file);
      img.alt = file.name;
      preview.appendChild(img);
    });
  });

  $('#postForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var msg = $('#postMessage');
    msg.textContent = 'Uploading...';
    try {
      var fd = new FormData(e.target);
      await api('/api/admin/posts', { method: 'POST', body: fd });
      e.target.reset();
      preview.innerHTML = '';
      msg.textContent = 'Post published.';
      loadPosts();
    } catch (err) {
      msg.textContent = err.message;
    }
  });

  function loadPosts() {
    api('/api/admin/posts').then(function (data) {
      var list = $('#postsList');
      if (!data.posts.length) {
        list.innerHTML = '<p class="admin-empty">No posts yet. Upload an image and description above.</p>';
        return;
      }
      list.innerHTML = data.posts.map(function (p) {
        var imgs = (p.images || []).map(function (i) {
          return '<img src="' + esc(i.url) + '" alt="">';
        }).join('');
        var desc = String(p.description || '').replace(/\n/g, ' ');
        return '<article class="admin-post-item">' +
          '<div class="admin-post-thumbs">' + imgs + '</div>' +
          '<div class="admin-post-info">' +
            '<p class="admin-post-desc">' + esc(desc.length > 240 ? desc.slice(0, 240) + '…' : desc) + '</p>' +
            '<p class="admin-muted admin-small">' + esc(fmtDate(p.createdAt)) + ' · ' + (p.images || []).length + ' image(s)</p>' +
          '</div>' +
          '<button class="admin-btn admin-btn--danger" type="button" data-delete-post="' + esc(p.id) + '">Delete</button>' +
        '</article>';
      }).join('');
    }).catch(function (err) { $('#postsList').innerHTML = '<p class="admin-empty">' + esc(err.message) + '</p>'; });
  }

  $('#postsList').addEventListener('click', async function (e) {
    var btn = e.target.closest('[data-delete-post]');
    if (!btn) return;
    if (!confirm('Delete this post and its uploaded images?')) return;
    try {
      await api('/api/admin/posts/' + encodeURIComponent(btn.getAttribute('data-delete-post')), { method: 'DELETE' });
      loadPosts();
    } catch (err) { alert(err.message); }
  });
  $('#refreshPostsBtn').addEventListener('click', loadPosts);

  // --- Admin availability ---
  var adminsCache = [];
  function fillAdminSelects() {
    var options = adminsCache.map(function (a) {
      return '<option value="' + esc(a.id) + '">' + esc(a.name) + (a.phone ? ' (' + esc(a.phone) + ')' : '') + '</option>';
    }).join('');
    $('#adminAvailabilitySelect').innerHTML = options;
    $('#slotAdminSelect').innerHTML = '<option value="">Any available admin</option>' + options;
  }

  function loadAdmins() {
    api('/api/admin/admins').then(function (data) {
      adminsCache = data.admins || [];
      fillAdminSelects();
      if (data.keywords) {
        $('#keywordUnavailable').textContent = data.keywords.unavailable;
        $('#keywordUnavailableDated').textContent = data.keywords.unavailable + ' YYYY-MM-DD';
        $('#keywordAvailable').textContent = data.keywords.available;
      }
      if (!$('#adminAvailabilityDate').value) $('#adminAvailabilityDate').value = data.today || '';
      var list = $('#adminsList');
      list.innerHTML = adminsCache.map(function (a) {
        var dates = a.unavailableDates || [];
        return '<div class="admin-slot-row">' +
          '<div>' +
            '<strong>' + esc(a.name) + '</strong>' +
            '<div class="admin-muted admin-small">' + (a.phone ? 'WhatsApp: ' + esc(a.phone) : 'No WhatsApp number configured (ADMIN_' + (a.id === 'admin-1' ? '1' : '2') + '_PHONE)') + '</div>' +
            '<div class="admin-small ' + (dates.length ? 'admin-ok' : 'admin-muted') + '">' +
              (dates.length ? 'Unavailable on: ' + dates.map(function (d) { return esc(fmtDate(d + 'T00:00:00')); }).join(', ') : 'Available on all dates') +
            '</div>' +
          '</div>' +
          '<div class="admin-slot-actions">' +
            '<button class="admin-btn admin-btn--small ' + (dates.length ? 'admin-btn--ghost' : '') + '" type="button" data-admin-date="' + esc(a.id) + '">Toggle today</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }).catch(function (err) { $('#adminsList').innerHTML = '<p class="admin-empty">' + esc(err.message) + '</p>'; });
  }

  $('#adminAvailabilityForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var msg = $('#adminAvailabilityMessage');
    msg.textContent = 'Updating...';
    try {
      var id = e.target.elements.adminId.value;
      var date = e.target.elements.date.value;
      var available = e.target.elements.available.value === 'true';
      await api('/api/admin/admins/' + encodeURIComponent(id) + '/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: date, available: available })
      });
      msg.textContent = 'Status updated. Online slots refreshed.';
      loadAdmins();
      loadSlots();
    } catch (err) { msg.textContent = err.message; }
  });

  $('#adminsList').addEventListener('click', async function (e) {
    var btn = e.target.closest('[data-admin-date]');
    if (!btn) return;
    var id = btn.getAttribute('data-admin-date');
    var admins = await api('/api/admin/admins').catch(function () { return { admins: adminsCache, today: '' }; });
    var today = admins.today || $('#adminAvailabilityDate').value || '';
    var admin = (admins.admins || adminsCache).find(function (a) { return a.id === id; });
    if (!admin) return;
    try {
      await api('/api/admin/admins/' + encodeURIComponent(id) + '/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: today, available: !(admin.unavailableDates || []).includes(today) })
      });
      $('#adminAvailabilityDate').value = today;
      loadAdmins();
      loadSlots();
    } catch (err) { alert(err.message); }
  });
  $('#refreshAdminsBtn').addEventListener('click', function () { loadAdmins(); loadSlots(); });

  // --- Slots ---
  $('#slotForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var msg = $('#slotMessage');
    msg.textContent = 'Saving slot...';
    try {
      await api('/api/admin/slots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: e.target.elements.date.value,
          time: e.target.elements.time.value,
          label: e.target.elements.label.value,
          adminId: e.target.elements.adminId.value
        })
      });
      e.target.reset();
      $('#slotAdminSelect').innerHTML = '<option value="">Any available admin</option>' +
        adminsCache.map(function (a) {
          return '<option value="' + esc(a.id) + '">' + esc(a.name) + (a.phone ? ' (' + esc(a.phone) + ')' : '') + '</option>';
        }).join('');
      msg.textContent = 'Slot added.';
      loadSlots();
    } catch (err) { msg.textContent = err.message; }
  });

  function loadSlots() {
    api('/api/admin/slots').then(function (data) {
      var list = $('#slotsList');
      if (!data.slots.length) {
        list.innerHTML = '<p class="admin-empty">No slots yet. Add a date and time above.</p>';
        return;
      }
      list.innerHTML = data.slots.map(function (s) {
        var statusText = s.adminUnavailable
          ? 'Admin unavailable'
          : (s.available ? 'Available' : 'Booked / Unavailable');
        return '<div class="admin-slot-row">' +
          '<div class="admin-slot-when"><strong>' + esc(fmtDate(s.date + 'T00:00:00')) + '</strong> · ' + esc(s.time) +
            (s.label ? ' <span class="admin-muted">(' + esc(s.label) + ')</span>' : '') +
            ' <span class="admin-muted admin-small">· ' + esc(s.adminName || 'Any available admin') + '</span>' +
            (s.adminUnavailable ? ' <span class="admin-blocked">Hidden online</span>' : '') + '</div>' +
          '<div class="admin-slot-actions">' +
            '<button class="admin-btn admin-btn--small ' + (s.available && !s.adminUnavailable ? '' : 'admin-btn--ghost') + '" type="button" data-toggle-slot="' + esc(s.id) + '" data-available="' + (s.available ? '1' : '0') + '">' +
              esc(statusText) + '</button>' +
            '<button class="admin-btn admin-btn--small admin-btn--danger" type="button" data-delete-slot="' + esc(s.id) + '">Delete</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }).catch(function (err) { $('#slotsList').innerHTML = '<p class="admin-empty">' + esc(err.message) + '</p>'; });
  }

  $('#slotsList').addEventListener('click', async function (e) {
    var toggle = e.target.closest('[data-toggle-slot]');
    var del = e.target.closest('[data-delete-slot]');
    try {
      if (toggle) {
        await api('/api/admin/slots/' + encodeURIComponent(toggle.getAttribute('data-toggle-slot')), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ available: toggle.getAttribute('data-available') !== '1' })
        });
        loadSlots();
      } else if (del) {
        if (!confirm('Delete this slot?')) return;
        await api('/api/admin/slots/' + encodeURIComponent(del.getAttribute('data-delete-slot')), { method: 'DELETE' });
        loadSlots();
      }
    } catch (err) { alert(err.message); }
  });
  $('#refreshSlotsBtn').addEventListener('click', loadSlots);

  // --- Bookings ---
  function loadBookings() {
    api('/api/admin/bookings').then(function (data) {
      var list = $('#bookingsList');
      if (!data.bookings.length) {
        list.innerHTML = '<p class="admin-empty">No bookings yet.</p>';
        return;
      }
      list.innerHTML = data.bookings.map(function (b) {
        var wa = b.whatsapp || {};
        var waText = wa.sent ? 'WhatsApp sent' : ('WhatsApp not sent' + (wa.reason ? ' — ' + wa.reason : ''));
        return '<div class="admin-booking-row">' +
          '<div>' +
            '<strong>' + esc(b.name) + '</strong> · ' + esc(b.phone) +
            '<div class="admin-muted admin-small">' +
              esc(fmtDate((b.date || '') + 'T00:00:00')) + ' ' + esc(b.time || '') +
              (b.service ? ' · ' + esc(b.service) : '') +
              (b.adminName ? ' · ' + esc(b.adminName) : '') +
              (b.note ? ' · ' + esc(b.note) : '') +
            '</div>' +
            '<div class="admin-small ' + (wa.sent ? 'admin-ok' : 'admin-muted') + '">' + esc(waText) + '</div>' +
          '</div>' +
          '<span class="admin-status">' + esc(b.status || 'confirmed') + '</span>' +
        '</div>';
      }).join('');
    }).catch(function (err) { $('#bookingsList').innerHTML = '<p class="admin-empty">' + esc(err.message) + '</p>'; });
  }
  $('#refreshBookingsBtn').addEventListener('click', loadBookings);

  // --- Init ---
  api('/api/admin/me').then(function (data) {
    if (data.authenticated) showDashboard(); else showLogin();
  }).catch(function () { showLogin(); });
})();
