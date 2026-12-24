(function () {
  'use strict';

  // Mobile navigation toggle
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.querySelector('.main-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      nav.classList.toggle('is-open');
    });
    nav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () { nav.classList.remove('is-open'); });
    });
  }

  // Subtle hero slideshow
  var heroSlides = document.querySelector('.hero-slides');
  if (heroSlides) {
    var slides = [
      'gallery/2e4cf4e16ea35caffe3c2187fcd599f3.jpg',
      'gallery/Comp3-4-ts1666208968.jpg',
      'gallery/Featured-Image-1024x683-ts1666208997.jpg'
    ];
    var idx = 0;
    heroSlides.style.backgroundImage = 'url("' + slides[0] + '")';
    if (slides.length > 1) {
      setInterval(function () {
        idx = (idx + 1) % slides.length;
        heroSlides.style.backgroundImage = 'url("' + slides[idx] + '")';
      }, 6000);
    }
  }

  // 3D work gallery carousel
  var carousel = document.querySelector('.carousel-3d');
  var galleryData = window.DRIPDROPS_GALLERY || [];
  if (carousel && galleryData.length) {
    var stage = carousel.querySelector('.carousel-stage');
    var counter = carousel.querySelector('.carousel-counter');
    var progress = carousel.querySelector('.carousel-progress-fill');
    var prevBtn = carousel.querySelector('.carousel-prev');
    var nextBtn = carousel.querySelector('.carousel-next');
    var active = 0;
    var timer = null;
    var stepDeg = 24;
    var maxOffset = 5;

    galleryData.forEach(function (item, i) {
      var slide = document.createElement('div');
      slide.className = 'carousel-slide';
      slide.setAttribute('role', 'listitem');
      var img = document.createElement('img');
      img.src = item.src;
      img.alt = item.alt || 'Drip Drops work';
      img.loading = i < 8 ? 'eager' : 'lazy';
      slide.appendChild(img);
      stage.appendChild(slide);
    });

    var slides = Array.prototype.slice.call(stage.children);
    var total = slides.length;

    slides.forEach(function (slide) {
      slide.querySelector('img').addEventListener('error', function () {
        var i = slides.indexOf(slide);
        if (i === -1) return;
        slide.remove();
        slides.splice(i, 1);
        total = slides.length;
        if (!total) return;
        if (active >= total) active = 0;
        render();
      });
    });

    function render() {
      var radius = Math.min(640, Math.max(320, carousel.clientWidth * 0.85));
      slides.forEach(function (slide, i) {
        var off = i - active;
        if (off > total / 2) off -= total;
        if (off < -total / 2) off += total;
        var abs = Math.abs(off);
        var visible = abs <= maxOffset;
        var angle = off * stepDeg;
        var rad = angle * Math.PI / 180;
        var x = Math.sin(rad) * radius;
        var z = (Math.cos(rad) - 1) * radius;
        var scale = 1 - Math.min(abs, maxOffset) * 0.07;
        var opacity = visible ? Math.max(0.12, 1 - abs * 0.15) : 0;
        slide.style.transform = 'translate3d(' + x.toFixed(1) + 'px, 0, ' + z.toFixed(1) + 'px) rotateY(' + (-angle * 0.7).toFixed(1) + 'deg) scale(' + scale.toFixed(3) + ')';
        slide.style.opacity = opacity;
        slide.style.zIndex = String(30 - abs);
        slide.style.pointerEvents = visible ? 'auto' : 'none';
        slide.classList.toggle('is-active', off === 0);
        slide.setAttribute('aria-hidden', visible ? 'false' : 'true');
      });
      counter.textContent = (active + 1) + ' / ' + total;
      progress.style.width = (((active + 1) / total) * 100).toFixed(2) + '%';
    }

    function go(step) {
      active = (active + step + total) % total;
      render();
    }
    function stopAuto() {
      if (timer) { clearInterval(timer); timer = null; }
    }
    function startAuto() {
      if (timer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      timer = setInterval(function () {
        if (!document.hidden && !carousel.matches(':hover')) go(1);
      }, 4500);
    }

    prevBtn.addEventListener('click', function () { stopAuto(); go(-1); });
    nextBtn.addEventListener('click', function () { stopAuto(); go(1); });

    var startX = null;
    var dragged = false;
    stage.addEventListener('pointerdown', function (e) {
      startX = e.clientX;
      dragged = false;
      stopAuto();
    });
    stage.addEventListener('pointerup', function (e) {
      if (startX === null) return;
      var dx = e.clientX - startX;
      startX = null;
      if (Math.abs(dx) > 35) {
        dragged = true;
        go(dx < 0 ? 1 : -1);
      }
    });
    stage.addEventListener('pointercancel', function () { startX = null; });
    stage.addEventListener('click', function (e) {
      if (dragged) { dragged = false; return; }
      var slide = e.target.closest('.carousel-slide');
      if (!slide) return;
      var idx = slides.indexOf(slide);
      if (idx !== active) { active = idx; render(); }
      var img = slide.querySelector('img');
      if (img) img.click();
    });

    document.addEventListener('keydown', function (e) {
      if (document.querySelector('.lightbox.is-open')) return;
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      var rect = carousel.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) return;
      if (e.key === 'ArrowLeft') { stopAuto(); go(-1); }
      if (e.key === 'ArrowRight') { stopAuto(); go(1); }
    });
    window.addEventListener('resize', render);
    render();
    startAuto();
  }

  // Populate photo strips (e.g. on About) from the same work gallery manifest
  var strips = document.querySelectorAll('[data-gallery-thumbs]');
  if (strips.length && galleryData.length) {
    strips.forEach(function (strip, s) {
      var count = Math.min(7, galleryData.length);
      for (var i = 0; i < count; i++) {
        var item = galleryData[(s * count + i) % galleryData.length];
        var button = document.createElement('button');
        button.className = 'work-thumb';
        button.type = 'button';
        button.setAttribute('aria-label', 'View photo');
        var img = document.createElement('img');
        img.loading = 'lazy';
        img.src = item.src;
        img.alt = item.alt || 'Drip Drops work';
        button.appendChild(img);
        strip.appendChild(button);
      }
    });
  }

  // Photo lightbox
  var images = Array.prototype.slice.call(
    document.querySelectorAll('.work-thumb img, .photo-grid img, .lightbox-target, .carousel-slide img')
  );
  if (!images.length) return;

  var box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML =
    '<button type="button" class="lightbox-close" aria-label="Close">&times;</button>' +
    '<button type="button" class="lightbox-nav lightbox-prev" aria-label="Previous">&#8249;</button>' +
    '<img alt="">' +
    '<button type="button" class="lightbox-nav lightbox-next" aria-label="Next">&#8250;</button>';
  document.body.appendChild(box);

  var boxImg = box.querySelector('img');
  var current = 0;

  function liveImages() {
    return Array.prototype.slice.call(
      document.querySelectorAll('.work-thumb img, .photo-grid img, .lightbox-target, .carousel-slide img')
    ).filter(function (img) { return img.isConnected; });
  }
  function show(i) {
    var imgs = liveImages();
    if (!imgs.length) return;
    current = (i + imgs.length) % imgs.length;
    boxImg.src = imgs[current].currentSrc || imgs[current].src;
    boxImg.alt = imgs[current].alt || '';
  }
  function open(i) {
    show(i);
    box.classList.add('is-open');
    box.setAttribute('aria-hidden', 'false');
  }
  function close() {
    box.classList.remove('is-open');
    box.setAttribute('aria-hidden', 'true');
  }

  images.forEach(function (img, i) {
    img.style.cursor = 'zoom-in';
    img.addEventListener('click', function () { open(i); });
  });
  box.querySelector('.lightbox-close').addEventListener('click', close);
  box.querySelector('.lightbox-prev').addEventListener('click', function () { show(current - 1); });
  box.querySelector('.lightbox-next').addEventListener('click', function () { show(current + 1); });
  box.addEventListener('click', function (e) { if (e.target === box) close(); });
  document.addEventListener('keydown', function (e) {
    if (!box.classList.contains('is-open')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') show(current - 1);
    if (e.key === 'ArrowRight') show(current + 1);
  });
})();
