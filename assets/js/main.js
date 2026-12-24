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

  // Photo lightbox
  var images = Array.prototype.slice.call(
    document.querySelectorAll('.work-thumb img, .photo-grid img, .lightbox-target')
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

  function show(i) {
    current = (i + images.length) % images.length;
    boxImg.src = images[current].currentSrc || images[current].src;
    boxImg.alt = images[current].alt || '';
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
