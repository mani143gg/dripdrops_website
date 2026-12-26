(function () {
  'use strict';

  var form = document.getElementById('bookingForm');
  if (!form) return;
  var slotsWrap = document.getElementById('bookingSlots');
  var msg = document.getElementById('bookingMessage');
  var formMsg = document.getElementById('bookingFormMessage');
  var selectedId = '';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtDate(s) {
    var d = new Date((s || '') + 'T00:00:00');
    return isNaN(d.getTime()) ? s : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function loadSlots() {
    fetch('/api/slots?available=1', { headers: { 'Accept': 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('API unavailable');
        return res.json();
      })
      .then(function (data) {
        var slots = (data && data.slots) || [];
        if (!slots.length) {
          slotsWrap.innerHTML = '<p class="booking-empty">No slots available right now. Please check back soon or contact us on WhatsApp.</p>';
          return;
        }
        slotsWrap.innerHTML = slots.map(function (s) {
          return '<button class="booking-slot' + (s.id === selectedId ? ' is-selected' : '') + '" type="button" data-slot-id="' + esc(s.id) + '">' +
            esc(fmtDate(s.date)) + ' · ' + esc(s.time) + (s.label ? ' · ' + esc(s.label) : '') +
            (s.adminName ? '<span class="booking-slot-admin">' + esc(s.adminName) + '</span>' : '') + '</button>';
        }).join('');
      })
      .catch(function () {
        slotsWrap.innerHTML = '<p class="booking-empty">Live slots are available when running the Drip Drops backend (<code>npm start</code>).</p>';
      });
  }

  slotsWrap.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-slot-id]');
    if (!btn) return;
    selectedId = btn.getAttribute('data-slot-id');
    Array.prototype.forEach.call(slotsWrap.querySelectorAll('.booking-slot'), function (b) {
      b.classList.toggle('is-selected', b === btn);
    });
    if (msg) {
      msg.style.display = 'block';
      msg.textContent = 'Selected slot: ' + btn.textContent.trim();
    }
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    formMsg.textContent = 'Booking your slot...';
    try {
      var payload = {
        name: form.name.value,
        phone: form.phone.value,
        service: form.service.value,
        note: form.note.value,
        slotId: selectedId || undefined
      };
      var res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'Booking failed');
      formMsg.textContent = 'Booking confirmed' + (data.booking && data.booking.adminName ? ' with ' + data.booking.adminName : '') + '! Our team will contact you on WhatsApp.';
      form.reset();
      selectedId = '';
      loadSlots();
    } catch (err) {
      formMsg.textContent = err.message;
    }
  });

  loadSlots();
})();
