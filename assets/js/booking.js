(function () {
  'use strict';

  var form = document.getElementById('bookingForm');
  if (!form) return;
  var calendarWrap = document.getElementById('bookingCalendar');
  var slotsWrap = document.getElementById('bookingSlots');
  var msg = document.getElementById('bookingMessage');
  var formMsg = document.getElementById('bookingFormMessage');
  var selectedId = '';
  var selectedDate = '';
  var slotList = [];
  var dayMap = {};
  var calRange = { from: '', to: '', today: '' };
  var viewYear = 0;
  var viewMonth = 0;

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function isoDate(y, m, day) {
    return y + '-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }
  function fmtDate(s) {
    var d = new Date((s || '') + 'T00:00:00');
    return isNaN(d.getTime()) ? s : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function showSelected() {
    var slot = slotList.find(function (s) { return s.id === selectedId; });
    if (msg) {
      if (slot) {
        msg.style.display = 'block';
        msg.textContent = 'Selected: ' + fmtDate(slot.date) + ' · ' + slot.time +
          (slot.label ? ' · ' + slot.label : '') + (slot.adminName ? ' · ' + slot.adminName : '');
      } else if (selectedDate) {
        msg.style.display = 'block';
        msg.textContent = 'Selected date: ' + fmtDate(selectedDate) + '. Choose a time slot below.';
      } else {
        msg.style.display = 'none';
        msg.textContent = '';
      }
    }
  }

  function renderSlotsForDate() {
    var daySlots = slotList.filter(function (s) { return s.date === selectedDate; });
    if (!selectedDate || !daySlots.length) {
      slotsWrap.innerHTML = '<p class="booking-empty">' +
        (selectedDate ? 'No open slots on ' + esc(fmtDate(selectedDate)) + '. Please choose another date.' : 'Choose a date on the calendar to see available time slots.') +
        '</p>';
      showSelected();
      return;
    }
    slotsWrap.innerHTML = '<p class="booking-slots-label">Available times on ' + esc(fmtDate(selectedDate)) + ':</p>' +
      daySlots.map(function (s) {
        return '<button class="booking-slot' + (s.id === selectedId ? ' is-selected' : '') + '" type="button" data-slot-id="' + esc(s.id) + '">' +
          esc(s.time) + (s.label ? ' · ' + esc(s.label) : '') +
          (s.adminName ? '<span class="booking-slot-admin">' + esc(s.adminName) + '</span>' : '') + '</button>';
      }).join('');
    showSelected();
  }

  function renderCalendar() {
    if (!calendarWrap) return;
    var firstOfMonth = new Date(viewYear, viewMonth, 1);
    var startWeekday = firstOfMonth.getDay();
    var daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    var monthStartIso = isoDate(viewYear, viewMonth, 1);
    var monthEndIso = isoDate(viewYear, viewMonth, daysInMonth - 1);
    var canPrev = !calRange.from || monthEndIso >= calRange.from;
    var canNext = !calRange.to || monthStartIso <= calRange.to;

    var cells = '';
    for (var i = 0; i < startWeekday; i++) cells += '<span class="cal-day cal-day--pad"></span>';
    for (var d = 1; d <= daysInMonth; d++) {
      var iso = isoDate(viewYear, viewMonth, d);
      var info = dayMap[iso];
      var status = info ? info.status : 'empty';
      var disabled = status !== 'available' || (calRange.today && iso < calRange.today) ||
        (calRange.from && iso < calRange.from) || (calRange.to && iso > calRange.to);
      var label = fmtDate(iso) + (info && info.reason ? ' — ' + info.reason : (disabled ? ' — Not available' : ' — ' + info.bookableCount + ' slot(s)'));
      var classes = ['cal-day', 'cal-day--' + status];
      if (iso === calRange.today) classes.push('cal-day--today');
      if (iso === selectedDate && !disabled) classes.push('cal-day--selected');
      cells += '<button type="button" class="' + classes.join(' ') + '" data-cal-date="' + iso + '"' +
        (disabled ? ' disabled' : '') + ' aria-label="' + esc(label) + '" title="' + esc(label) + '">' +
        '<span>' + d + '</span>' + (status === 'available' ? '<i class="cal-dot" aria-hidden="true"></i>' : '') + '</button>';
    }

    calendarWrap.innerHTML =
      '<div class="cal-head">' +
        '<button type="button" class="cal-nav" data-cal-nav="-1" aria-label="Previous month"' + (canPrev ? '' : ' disabled') + '>&#8249;</button>' +
        '<strong class="cal-title">' + MONTHS[viewMonth] + ' ' + viewYear + '</strong>' +
        '<button type="button" class="cal-nav" data-cal-nav="1" aria-label="Next month"' + (canNext ? '' : ' disabled') + '>&#8250;</button>' +
      '</div>' +
      '<div class="cal-weekdays">' + WEEKDAYS.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
      '<div class="cal-grid">' + cells + '</div>' +
      '<div class="cal-legend">' +
        '<span><i class="cal-legend-dot cal-legend-dot--available"></i>Available</span>' +
        '<span><i class="cal-legend-dot cal-legend-dot--blocked"></i>Admin unavailable</span>' +
        '<span><i class="cal-legend-dot cal-legend-dot--booked"></i>Fully booked</span>' +
        '<span><i class="cal-legend-dot cal-legend-dot--empty"></i>No slots</span>' +
      '</div>';
  }

  calendarWrap.addEventListener('click', function (e) {
    var nav = e.target.closest('[data-cal-nav]');
    if (nav && !nav.disabled) {
      var delta = Number(nav.getAttribute('data-cal-nav'));
      var next = new Date(viewYear, viewMonth + delta, 1);
      viewYear = next.getFullYear();
      viewMonth = next.getMonth();
      renderCalendar();
      return;
    }
    var day = e.target.closest('[data-cal-date]');
    if (!day || day.disabled) return;
    selectedDate = day.getAttribute('data-cal-date');
    selectedId = '';
    renderCalendar();
    renderSlotsForDate();
  });

  slotsWrap.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-slot-id]');
    if (!btn) return;
    selectedId = btn.getAttribute('data-slot-id');
    Array.prototype.forEach.call(slotsWrap.querySelectorAll('.booking-slot'), function (b) {
      b.classList.toggle('is-selected', b === btn);
    });
    showSelected();
  });

  function loadData(keepDate) {
    var API = (window.DRIPDROPS_CONFIG && window.DRIPDROPS_CONFIG.API_BASE) || '';
    Promise.all([
      fetch(API + '/api/calendar', { headers: { 'Accept': 'application/json' } }),
      fetch(API + '/api/slots?available=1', { headers: { 'Accept': 'application/json' } })
    ]).then(function (responses) {
      if (!responses[0].ok || !responses[1].ok) throw new Error('API unavailable');
      return Promise.all([responses[0].json(), responses[1].json()]);
    }).then(function (results) {
      var cal = results[0] || {};
      slotList = (results[1] && results[1].slots) || [];
      dayMap = {};
      (cal.days || []).forEach(function (day) { dayMap[day.date] = day; });
      calRange = {
        from: cal.from || '',
        to: cal.to || '',
        today: cal.today || new Date().toISOString().slice(0, 10)
      };

      // Keep the previously selected date if it is still bookable, otherwise pick the first open date.
      var availableDates = (cal.days || []).filter(function (d) { return d.status === 'available'; }).map(function (d) { return d.date; });
      if (!keepDate || availableDates.indexOf(selectedDate) === -1) {
        selectedDate = availableDates.length ? availableDates[0] : '';
        selectedId = '';
      }
      if (selectedDate) {
        var dt = new Date(selectedDate + 'T00:00:00');
        viewYear = dt.getFullYear();
        viewMonth = dt.getMonth();
      } else {
        var now = new Date(calRange.today + 'T00:00:00');
        viewYear = now.getFullYear();
        viewMonth = now.getMonth();
      }
      renderCalendar();
      if (!availableDates.length) {
        slotsWrap.innerHTML = '<p class="booking-empty">No appointment dates are available right now. Please check back soon or contact us on WhatsApp.</p>';
        if (msg) { msg.style.display = 'none'; msg.textContent = ''; }
      } else {
        renderSlotsForDate();
      }
    }).catch(function () {
      if (calendarWrap) {
        calendarWrap.innerHTML = '<p class="booking-empty">Live availability is shown when running the Drip Drops backend (<code>npm start</code>).</p>';
      }
      slotsWrap.innerHTML = '';
    });
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    formMsg.textContent = 'Booking your slot...';
    try {
      var payload = {
        name: form.elements.name.value,
        phone: form.elements.phone.value,
        service: form.elements.service.value,
        note: form.elements.note.value,
        slotId: selectedId || undefined
      };
      var API = (window.DRIPDROPS_CONFIG && window.DRIPDROPS_CONFIG.API_BASE) || '';
      var res = await fetch(API + '/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'Booking failed');
      formMsg.textContent = 'Booking confirmed' + (data.booking && data.booking.adminName ? ' with ' + data.booking.adminName : '') + '! Our team will contact you on WhatsApp.';
      form.reset();
      selectedId = '';
      loadData(true);
    } catch (err) {
      formMsg.textContent = err.message;
      loadData(true);
    }
  });

  loadData(false);
})();
