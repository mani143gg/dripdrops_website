(function () {
  'use strict';

  var feed = document.getElementById('postsFeed');
  if (!feed) return;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtDate(s) {
    var d = new Date(s);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function buildPost(post) {
    var images = post.images || [];
    if (!images.length) return null;
    var article = document.createElement('article');
    article.className = 'ig-post';

    var head = document.createElement('div');
    head.className = 'ig-post-head';
    head.innerHTML =
      '<img class="ig-post-avatar" src="gallery/logo-ts1665599447.png" alt="">' +
      '<div><span class="ig-post-brand">Drip Drops</span>' +
      '<span class="ig-post-date">' + esc(fmtDate(post.createdAt)) + '</span></div>';
    article.appendChild(head);

    var carousel = document.createElement('div');
    carousel.className = 'ig-carousel' + (images.length > 1 ? ' has-multiple' : '');
    var track = document.createElement('div');
    track.className = 'ig-carousel-track';

    images.forEach(function (img) {
      var slide = document.createElement('div');
      slide.className = 'ig-slide';
      var el = document.createElement('img');
      el.src = img.url;
      el.alt = post.description || 'Drip Drops post';
      el.loading = 'lazy';
      el.addEventListener('click', function () {
        if (window.DripDropsLightbox) window.DripDropsLightbox.openWith(el);
      });
      slide.appendChild(el);
      track.appendChild(slide);
    });
    carousel.appendChild(track);
    article.appendChild(carousel);

    if (images.length > 1) {
      var prev = document.createElement('button');
      prev.type = 'button';
      prev.className = 'ig-arrow ig-arrow--prev';
      prev.setAttribute('aria-label', 'Previous image');
      prev.textContent = '\u2039';
      var next = document.createElement('button');
      next.type = 'button';
      next.className = 'ig-arrow ig-arrow--next';
      next.setAttribute('aria-label', 'Next image');
      next.textContent = '\u203A';
      var dots = document.createElement('div');
      dots.className = 'ig-dots';
      for (var i = 0; i < images.length; i++) {
        var dot = document.createElement('span');
        dot.className = 'ig-dot' + (i === 0 ? ' is-active' : '');
        dots.appendChild(dot);
      }

      var index = 0;
      function goTo(n) {
        index = (n + images.length) % images.length;
        track.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' });
      }
      function updateDots() {
        var active = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
        index = Math.max(0, Math.min(images.length - 1, active));
        Array.prototype.forEach.call(dots.children, function (d, i) {
          d.classList.toggle('is-active', i === index);
        });
      }
      prev.addEventListener('click', function () { goTo(index - 1); });
      next.addEventListener('click', function () { goTo(index + 1); });
      var scrollTimer = null;
      track.addEventListener('scroll', function () {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(updateDots, 60);
      }, { passive: true });
      carousel.appendChild(prev);
      carousel.appendChild(next);
      carousel.appendChild(dots);
    }

    var body = document.createElement('div');
    body.className = 'ig-post-body';
    var desc = document.createElement('p');
    desc.className = 'ig-post-desc';
    desc.textContent = post.description || '';
    body.appendChild(desc);
    article.appendChild(body);
    return article;
  }

  var API = (window.DRIPDROPS_CONFIG && window.DRIPDROPS_CONFIG.API_BASE) || '';
  fetch(API + '/api/posts', { headers: { 'Accept': 'application/json' } })
    .then(function (res) {
      if (!res.ok) throw new Error('API unavailable');
      return res.json();
    })
    .then(function (data) {
      var posts = (data && data.posts) || [];
      if (!posts.length) {
        feed.innerHTML = '<p class="posts-empty">No posts yet. Check back soon for updates from our team.</p>';
        return;
      }
      feed.innerHTML = '';
      posts.forEach(function (p) {
        var node = buildPost(p);
        if (node) feed.appendChild(node);
      });
    })
    .catch(function () {
      feed.innerHTML = '<p class="posts-empty">Posts load when the Drip Drops backend is running. Start the server with <code>npm start</code> and open <code>http://localhost:3000/gallery.html</code>.</p>';
    });
})();
