/*
  Terrace product page (spec §5.4): gallery carousel and lightbox, quantity stepper, share, sticky add-to-cart bar,
  "Frequently bought together" (the product rails are in terrace.js). Plain JavaScript; loaded by Product/_ProductDetailsPictures.
  nopCommerce's own scripts keep doing the real work (attribute changes, AjaxCart); this file only adds to the page,
  and everything still works without it (links open the full-size images, the form posts).
*/
(function () {
  'use strict';

  var doc = document;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var desktop = window.matchMedia('(min-width: 64rem)');

  function qs(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qsa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function format(text, a, b) { return String(text || '').replace('{0}', a).replace('{1}', b); }
  function behavior() { return reduceMotion.matches ? 'auto' : 'smooth'; }
  function iconsUrl() { var el = qs('[data-t-icons]'); return el ? el.getAttribute('data-t-icons') : ''; }

  /* ---------------------------------------------------------------- gallery ---------------------------------------------------------------- */
  function initGallery(gallery) {
    var track = qs('[data-t-gallery-track]', gallery);
    if (!track) return;
    var slides = function () { return qsa('.t-gallery__slide', track).filter(function (s) { return s.style.display !== 'none'; }); };
    var counterText = gallery.getAttribute('data-counter') || '{0} / {1}';

    // dots and counter for the phone carousel (rebuilt when nopCommerce hides pictures for a combination)
    var nav = doc.createElement('div');
    nav.className = 't-gallery__nav';
    gallery.insertBefore(nav, track.nextSibling);
    var current = 0;

    function buildNav() {
      var list = slides();
      nav.innerHTML = '';
      nav.hidden = list.length < 2;
      if (list.length < 2) return;
      var dots = doc.createElement('div');
      dots.className = 't-gallery__dots';
      list.forEach(function (slide, i) {
        slide.setAttribute('aria-label', format(counterText, i + 1, list.length));
        var dot = doc.createElement('button');
        dot.type = 'button';
        dot.className = 't-gallery__dot';
        dot.setAttribute('aria-label', format(counterText, i + 1, list.length));
        dot.addEventListener('click', function () { goTo(i); });
        dots.appendChild(dot);
      });
      var counter = doc.createElement('p');
      counter.className = 't-gallery__counter';
      counter.setAttribute('aria-hidden', 'true');
      nav.appendChild(dots);
      nav.appendChild(counter);
      paint(Math.min(current, list.length - 1));
    }

    function paint(index) {
      current = index;
      var list = slides();
      qsa('.t-gallery__dot', nav).forEach(function (dot, i) {
        if (i === index) dot.setAttribute('aria-current', 'true'); else dot.removeAttribute('aria-current');
      });
      var counter = qs('.t-gallery__counter', nav);
      if (counter) counter.textContent = (index + 1) + ' / ' + list.length;
    }

    function goTo(index, instant) {
      var slide = slides()[index];
      if (!slide || desktop.matches) return;
      track.scrollBy({ left: slide.getBoundingClientRect().left - track.getBoundingClientRect().left, behavior: instant ? 'auto' : behavior() });
      paint(index);
    }

    var scrollTimer;
    track.addEventListener('scroll', function () {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(function () {
        var list = slides();
        var width = track.clientWidth || 1;
        var index = Math.round(Math.abs(track.scrollLeft) / width);
        paint(Math.max(0, Math.min(list.length - 1, index)));
      }, 60);
    }, { passive: true });

    buildNav();

    // nopCommerce swaps the first image for an attribute value's picture: show it
    if (window.jQuery) {
      window.jQuery(doc).on('product_attributes_changed', function (event) {
        var data = event.changedData || {};
        if (data.pictureIds) buildNav();
        if (data.pictureDefaultSizeUrl) {
          var first = qs('.t-gallery__img', track);
          if (first) first.removeAttribute('srcset');
          goTo(0);
        }
      });
    }

    // lightbox
    var links = function () { return qsa('[data-t-zoom]', track).filter(function (a) { return a.closest('.t-gallery__slide').style.display !== 'none'; }); };
    track.addEventListener('click', function (event) {
      var link = event.target.closest('[data-t-zoom]');
      if (!link || typeof HTMLDialogElement !== 'function') return;
      event.preventDefault();
      openLightbox(gallery, links(), links().indexOf(link), link);
    });
  }

  var lightbox;
  function openLightbox(gallery, links, start, opener) {
    if (!links.length) return;
    var t = function (name, fallback) { return gallery.getAttribute('data-' + name) || fallback; };
    var icons = iconsUrl();
    var icon = function (name) { return '<svg class="t-icon" aria-hidden="true"><use href="' + icons + '#' + name + '"></use></svg>'; };

    if (lightbox) lightbox.remove();
    lightbox = doc.createElement('dialog');
    lightbox.className = 't-shell t-lightbox';
    lightbox.setAttribute('aria-label', gallery.getAttribute('aria-label') || '');
    lightbox.innerHTML =
      '<div class="t-lightbox__bar"><p class="t-lightbox__count" aria-live="polite"></p>' +
      '<button type="button" class="t-iconbtn t-lightbox__close" data-close aria-label="' + t('close', 'Close') + '">' + icon('close') + '</button></div>' +
      '<ul class="t-lightbox__track"></ul>' +
      '<button type="button" class="t-iconbtn t-lightbox__arrow t-lightbox__arrow--prev" data-prev aria-label="' + t('prev', 'Previous') + '">' + icon('arrow-left') + '</button>' +
      '<button type="button" class="t-iconbtn t-lightbox__arrow t-lightbox__arrow--next" data-next aria-label="' + t('next', 'Next') + '">' + icon('arrow-right') + '</button>';
    var track = qs('.t-lightbox__track', lightbox);
    links.forEach(function (link) {
      var source = qs('img', link);
      var li = doc.createElement('li');
      li.className = 't-lightbox__slide';
      var img = doc.createElement('img');
      img.alt = source ? source.alt : '';
      img.setAttribute('data-src', link.getAttribute('href'));
      img.draggable = false;
      li.appendChild(img);
      track.appendChild(li);
    });
    doc.body.appendChild(lightbox);

    var index = start;
    var load = function (i) {
      var img = qsa('img', track)[i];
      if (img && !img.src) img.src = img.getAttribute('data-src');
    };
    var show = function (i, instant) {
      index = Math.max(0, Math.min(links.length - 1, i));
      [index, index + 1, index - 1].forEach(load);
      track.scrollBy({ left: track.children[index].getBoundingClientRect().left - track.getBoundingClientRect().left, behavior: instant ? 'auto' : behavior() });
      qs('.t-lightbox__count', lightbox).textContent = (index + 1) + ' / ' + links.length;
      qs('[data-prev]', lightbox).disabled = index === 0;
      qs('[data-next]', lightbox).disabled = index === links.length - 1;
    };
    var unzoom = function () { qsa('.is-zoomed', track).forEach(function (el) { el.classList.remove('is-zoomed'); }); };

    var scrollTimer;
    track.addEventListener('scroll', function () {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(function () {
        if (!track.isConnected) return;
        var i = Math.round(Math.abs(track.scrollLeft) / (track.clientWidth || 1));
        if (i !== index) { unzoom(); index = i; [i, i + 1, i - 1].forEach(load); }
        qs('.t-lightbox__count', lightbox).textContent = (index + 1) + ' / ' + links.length;
        qs('[data-prev]', lightbox).disabled = index === 0;
        qs('[data-next]', lightbox).disabled = index === links.length - 1;
      }, 80);
    }, { passive: true });

    lightbox.addEventListener('click', function (event) {
      if (event.target.closest('[data-close]')) { lightbox.close(); return; }
      if (event.target.closest('[data-prev]')) { unzoom(); show(index - 1); return; }
      if (event.target.closest('[data-next]')) { unzoom(); show(index + 1); return; }
      var img = event.target.closest('.t-lightbox__slide img');
      if (img) {
        // zoom: twice the size inside the slide, scrolled to the point that was clicked; click again to fit
        var slide = img.parentNode;
        var rect = img.getBoundingClientRect();
        var fx = (event.clientX - rect.left) / rect.width, fy = (event.clientY - rect.top) / rect.height;
        var zoomed = slide.classList.toggle('is-zoomed');
        if (zoomed) {
          slide.scrollLeft = img.offsetWidth * fx - slide.clientWidth / 2;
          slide.scrollTop = img.offsetHeight * fy - slide.clientHeight / 2;
        }
      } else if (event.target === lightbox || event.target.classList.contains('t-lightbox__slide')) {
        lightbox.close();
      }
    });
    lightbox.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        var rtl = getComputedStyle(lightbox).direction === 'rtl';
        var forward = (event.key === 'ArrowRight') !== rtl;
        unzoom();
        show(index + (forward ? 1 : -1));
        event.preventDefault();
      }
    });
    lightbox.addEventListener('close', function () {
      window.clearTimeout(scrollTimer);
      doc.documentElement.classList.remove('t-locked');
      if (opener && opener.focus) opener.focus({ preventScroll: true });
      lightbox.remove();
      lightbox = null;
    });

    doc.documentElement.classList.add('t-locked');
    lightbox.showModal();
    show(start, true);
    qs('[data-close]', lightbox).focus();
  }

  /* ---------------------------------------------------------- quantity stepper ---------------------------------------------------------- */
  function initStepper(buy) {
    var input = qs('input.qty-input', buy);
    if (!input || input.closest('.t-qty')) return;
    var labels = buy.closest('[data-t-pdp]');
    var wrap = doc.createElement('div');
    wrap.className = 't-qty';
    input.parentNode.insertBefore(wrap, input);
    var make = function (dir, label, icon) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.className = 't-qty__btn';
      b.setAttribute('aria-label', label);
      b.innerHTML = icon;
      b.addEventListener('click', function () {
        var value = parseInt(input.value, 10);
        if (isNaN(value)) value = 1;
        input.value = Math.max(1, value + dir);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (window.jQuery) window.jQuery(input).trigger('input');
      });
      return b;
    };
    var svg = function (n) { return '<svg class="t-icon" aria-hidden="true"><use href="' + iconsUrl() + '#' + n + '"></use></svg>'; };
    wrap.appendChild(make(-1, (labels && labels.getAttribute('data-less')) || '−', svg('minus')));
    wrap.appendChild(input);
    wrap.appendChild(make(1, (labels && labels.getAttribute('data-more')) || '+', svg('plus')));
    input.setAttribute('inputmode', 'numeric');
  }

  /* ---------------------------------------------------------------- share ---------------------------------------------------------------- */
  function initShare(button) {
    var canShare = !!navigator.share;
    var canCopy = !!(navigator.clipboard && window.isSecureContext);
    if (!canShare && !canCopy) return;
    button.hidden = false;
    button.addEventListener('click', function () {
      var url = (qs('link[rel="canonical"]') || {}).href || location.href;
      if (canShare) {
        navigator.share({ title: doc.title, url: url }).catch(function () { });
        return;
      }
      navigator.clipboard.writeText(url).then(function () {
        var label = qs('span', button);
        var before = label.textContent;
        label.textContent = button.getAttribute('data-copied') || before;
        window.setTimeout(function () { label.textContent = before; }, 2000);
      });
    });
  }

  /* --------------------------------------------------------- sticky add-to-cart bar --------------------------------------------------------- */
  function initBuybar(page, bar) {
    var main = qs('.add-to-cart-button', page);
    if (!main) return;
    var options = qs('[data-t-buybar-options]', bar);
    var shown = null;
    var show = function (on) {
      if (on === shown) return;
      shown = on;
      bar.classList.toggle('is-visible', on);
      bar.setAttribute('aria-hidden', on ? 'false' : 'true');
      if (on) bar.removeAttribute('inert'); else bar.setAttribute('inert', '');
      doc.documentElement.classList.toggle('t-has-buybar', on);
    };
    // only once the button has scrolled away upwards, not before the visitor reaches it (a scroll check rather than an
    // IntersectionObserver: a jump past the button never intersects it)
    var ticking = false;
    var update = function () {
      ticking = false;
      show(main.getBoundingClientRect().bottom < 0);
    };
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();

    var describe = function () {
      var parts = [];
      qsa('.attributes dd', page).forEach(function (dd) {
        if (dd.style.display === 'none') return;
        var select = qs('select', dd);
        if (select && select.value && select.value !== '0') { parts.push(select.options[select.selectedIndex].text.trim()); return; }
        qsa('input:checked', dd).forEach(function (input) {
          var label = qs('label[for="' + input.id + '"]', dd);
          var name = label ? (label.textContent.trim() || (qs('[title]', label) || {}).title) : '';
          if (!name) { var holder = input.closest('label'); name = holder && qs('[title]', holder) ? qs('[title]', holder).title : ''; }
          if (name) parts.push(name);
        });
      });
      options.textContent = parts.join(' · ');
    };
    page.addEventListener('change', describe);
    describe();

    qs('[data-t-buybar-add]', bar).addEventListener('click', function () { main.click(); });
  }

  /* --------------------------------------------------------- frequently bought together --------------------------------------------------------- */
  function initFbt(box) {
    var totals = {};
    try { totals = JSON.parse(box.getAttribute('data-totals') || '{}'); } catch (e) { }
    var checks = qsa('[data-t-fbt-item]', box);
    var total = qs('[data-t-fbt-total]', box);
    var add = qs('[data-t-fbt-add]', box);
    var mask = function () {
      return checks.reduce(function (m, c) { return c.checked ? m | parseInt(c.getAttribute('data-bit'), 10) : m; }, 0);
    };
    var paint = function () {
      var m = mask();
      total.textContent = m ? (totals[m] || '') : '–';
      add.disabled = m === 0;
      checks.forEach(function (c) { c.closest('.t-fbt__item').classList.toggle('is-off', !c.checked); });
    };
    box.addEventListener('change', paint);
    paint();

    // nopCommerce's AjaxCart takes one request at a time: wait for each to finish before the next
    var whenIdle = function (next) {
      var tries = 0;
      (function wait() {
        if (!window.AjaxCart || window.AjaxCart.loadWaiting === false || ++tries > 150) { next(); return; }
        window.setTimeout(wait, 100);
      })();
    };
    add.addEventListener('click', function () {
      if (!window.AjaxCart) return;
      var queue = checks.filter(function (c) { return c.checked; });
      add.classList.add('is-busy');
      add.disabled = true;
      (function step() {
        var check = queue.shift();
        if (!check) { whenIdle(function () { add.classList.remove('is-busy'); paint(); }); return; }
        whenIdle(function () {
          if (check.hasAttribute('data-self')) {
            var main = qs('#add-to-cart-button-' + box.getAttribute('data-productid'));
            if (main) main.click();
          } else {
            window.AjaxCart.addproducttocart_catalog(check.getAttribute('data-url'));
          }
          window.setTimeout(step, 50);
        });
      })();
    });
  }

  /* ------------------------------------------------- info column: sticky, also when taller than the window ------------------------------------------------- */
  // A column taller than the window sticks by its bottom edge instead, so its end is reachable while the gallery scrolls.
  function initInfo(info) {
    if (!('ResizeObserver' in window)) return;
    var update = function () {
      var header = qs('.t-header.is-scrolled:not(.is-hidden)');
      var top = 24 + (header ? header.offsetHeight : 0);
      var room = window.innerHeight - info.offsetHeight - 24;
      info.style.setProperty('--t-info-top', Math.min(top, room) + 'px');
    };
    new ResizeObserver(update).observe(info);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', function () { window.requestAnimationFrame(update); }, { passive: true });
    update();
  }

  /* ------------------------------------------------- attribute squares: accessible names ------------------------------------------------- */
  // nopCommerce's colour and image squares name their radio only through a title on a span; give the radio the name.
  function labelSquares(page) {
    qsa('.attribute-squares input', page).forEach(function (input) {
      if (input.getAttribute('aria-label')) return;
      var li = input.closest('li');
      var holder = li && (qs('[title]', li) || qs('.tooltip-header', li));
      var name = holder ? (holder.getAttribute('title') || holder.textContent || '').trim() : '';
      if (name) input.setAttribute('aria-label', name);
    });
  }

  function init() {
    qsa('[data-t-gallery]').forEach(initGallery);
    var page = qs('[data-t-pdp]');
    if (page) {
      labelSquares(page);
      var buy = qs('[data-t-buy]', page);
      if (buy) initStepper(buy);
      var share = qs('[data-t-share]', page);
      if (share) initShare(share);
      var info = qs('[data-t-pdp-info]', page);
      if (info) initInfo(info);
      var bar = qs('[data-t-buybar]', page);
      if (bar) initBuybar(page, bar);
    }
    qsa('[data-t-fbt]').forEach(initFbt);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})();
