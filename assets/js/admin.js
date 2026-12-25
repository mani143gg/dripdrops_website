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
  async function api(url, options) {
    var res = await fetch(url, options || {});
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
          date: e.target.date.value,
          time: e.target.time.value,
          label: e.target.label.value
        })
      });
      e.target.reset();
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
        return '<div class="admin-slot-row">' +
          '<div class="admin-slot-when"><strong>' + esc(fmtDate(s.date + 'T00:00:00')) + '</strong> · ' + esc(s.time) +
            (s.label ? ' <span class="admin-muted">(' + esc(s.label) + ')</span>' : '') + '</div>' +
          '<div class="admin-slot-actions">' +
            '<button class="admin-btn admin-btn--small ' + (s.available ? '' : 'admin-btn--ghost') + '" type="button" data-toggle-slot="' + esc(s.id) + '" data-available="' + (s.available ? '1' : '0') + '">' +
              (s.available ? 'Available' : 'Booked / Unavailable') + '</button>' +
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
