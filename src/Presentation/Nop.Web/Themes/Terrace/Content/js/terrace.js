/*
  Terrace storefront behaviour: header, navigation drawer, mega menu, search overlay, header counters.
  Plain JavaScript, no dependencies; loaded with the footer scripts. Everything works without it: links stay links and
  the mega menu also opens with keyboard focus (:focus-within).
*/
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var desktop = window.matchMedia('(min-width: 64rem)');
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // The horizontal bar with mega panels: wide screen and not switched to the drawer (is-compact).
  function isBar() { return desktop.matches && !(header && header.classList.contains('is-compact')); }

  function qs(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qsa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  var header = qs('[data-t-header]');
  var nav = qs('#t-nav');
  var scrim = qs('[data-t-scrim]');
  var search = qs('[data-t-search]');

  /* ---------- focus helpers ---------- */
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function trapFocus(container, event) {
    if (event.key !== 'Tab') return;
    var items = qsa(FOCUSABLE, container).filter(function (el) { return el.offsetParent !== null; });
    if (!items.length) return;
    var first = items[0], last = items[items.length - 1];
    if (event.shiftKey && doc.activeElement === first) { last.focus(); event.preventDefault(); }
    else if (!event.shiftKey && doc.activeElement === last) { first.focus(); event.preventDefault(); }
    // Safari (by default) and a modal <dialog> can move focus past the last stop we know of: links Safari skips, or the
    // browser's own controls. If this Tab takes focus out of a still-open container, bring it back to the other end:
    // at once when it lands elsewhere on the page (focusin), else on the next tick (it left the page).
    else {
      var isOpen = function () { return container.open || container.getAttribute('aria-modal') === 'true'; };
      var back = function () {
        var stops = qsa(FOCUSABLE, container).filter(function (el) { return el.offsetParent !== null && el.tagName !== 'A'; });
        (event.shiftKey ? (stops[stops.length - 1] || last) : (stops[0] || first)).focus();
      };
      var onFocus = function (e) { if (isOpen() && !container.contains(e.target)) back(); };
      doc.addEventListener('focusin', onFocus, true);
      setTimeout(function () {
        doc.removeEventListener('focusin', onFocus, true);
        if (isOpen() && !container.contains(doc.activeElement)) back();
      }, 0);
    }
  }

  // Shared with terrace-catalog.js (filter sheet).
  window.Terrace = { trapFocus: trapFocus };

  /* ---------- header: shrink after scrolling, hide on the way down, show on the way up ---------- */
  if (header && !doc.documentElement.classList.contains('t-hdr-static')) {
    var lastY = window.scrollY, ticking = false;
    var update = function () {
      var y = window.scrollY;
      // Hysteresis: the shrunk bar is 8 px lower, and scroll anchoring moves the page by that much, so one threshold
      // made short pages flip between the two heights forever.
      if (y > 40) header.classList.add('is-scrolled');
      else if (y < 4) header.classList.remove('is-scrolled');
      var anyOpen = header.querySelector('.t-nav__item.is-open') || (search && search.classList.contains('is-open'));
      if (!reduceMotion.matches && !anyOpen && y > 240 && y - lastY > 6) header.classList.add('is-hidden');
      else if (lastY - y > 4 || y <= 240) header.classList.remove('is-hidden');
      lastY = y;
      ticking = false;
    };
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    header.addEventListener('focusin', function () { header.classList.remove('is-hidden'); });
    update();
  }

  /* ---------- mega menu (desktop) and sub-menus (drawer) ---------- */
  function setItem(item, open) {
    item.classList.toggle('is-open', open);
    var toggle = qs('.t-nav__toggle', item);
    if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function closeAllItems(except) {
    qsa('.t-nav__item.is-open', nav).forEach(function (item) { if (item !== except) setItem(item, false); });
  }

  if (nav) {
    qsa('.t-nav__toggle', nav).forEach(function (toggle) {
      toggle.addEventListener('click', function () {
        var item = toggle.closest('.t-nav__item');
        var open = !item.classList.contains('is-open');
        if (isBar()) closeAllItems(item);
        setItem(item, open);
      });
    });

    // Hover intent: open after a short pause, close a little after the pointer leaves.
    qsa('.t-nav__item.has-mega', nav).forEach(function (item) {
      var openTimer, closeTimer;
      item.addEventListener('mouseenter', function () {
        if (!isBar() || !finePointer.matches) return;
        clearTimeout(closeTimer);
        openTimer = setTimeout(function () { closeAllItems(item); setItem(item, true); }, 120);
      });
      item.addEventListener('mouseleave', function () {
        if (!isBar() || !finePointer.matches) return;
        clearTimeout(openTimer);
        closeTimer = setTimeout(function () { setItem(item, false); }, 160);
      });
    });

    doc.addEventListener('click', function (e) {
      if (isBar() && !e.target.closest('.t-nav__item')) closeAllItems();
    });

    // Compact header: when the menu doesn't fit on one line, keep the drawer on wide screens too (rather than wrap
    // into the top bar or hide items). The natural width is measured in bar mode and remembered.
    var list = qs('.t-nav__list', nav);
    var bar = qs('.t-header__bar', header);
    var naturalWidth = 0;
    // Switching between bar and drawer must not animate (the drawer would slide out of view on page load).
    var setCompact = function (on) {
      if (header.classList.contains('is-compact') === on) return;
      header.classList.add('t-no-anim');
      header.classList.toggle('is-compact', on);
      window.requestAnimationFrame(function () { window.requestAnimationFrame(function () { header.classList.remove('t-no-anim'); }); });
    };
    var fit = function () {
      if (!list || !bar || !header) return;
      if (!desktop.matches) { setCompact(false); return; }
      if (!header.classList.contains('is-compact')) {
        naturalWidth = Math.max(naturalWidth, list.scrollWidth);
        if (list.scrollWidth > list.clientWidth + 1) { closeAllItems(); setCompact(true); }
        return;
      }
      var logo = qs('.t-header__logo', bar), actions = qs('.t-header__actions', bar);
      var gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
      var room = bar.clientWidth - parseFloat(getComputedStyle(bar).paddingLeft) - parseFloat(getComputedStyle(bar).paddingRight);
      // the centred layout (Theme Manager) gives the menu a row of its own
      if (!doc.documentElement.classList.contains('t-hdr-centered')) room -= (logo ? logo.offsetWidth : 0) + (actions ? actions.offsetWidth : 0) + 2 * gap;
      if (naturalWidth && room >= naturalWidth) {
        closeDrawer();
        setCompact(false);
        fit();
      }
    };
    var fitTimer;
    window.addEventListener('resize', function () { clearTimeout(fitTimer); fitTimer = setTimeout(fit, 80); });
    desktop.addEventListener('change', fit);
    fit();
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(fit);
  }

  /* ---------- navigation drawer (below 64rem, or a compact header) ---------- */
  var menuButton = qs('[data-t-menu-open]');
  var lastFocus = null;
  function drawerKeys(e) {
    if (e.key === 'Escape') closeDrawer();
    else trapFocus(nav, e);
  }
  function openDrawer() {
    if (!nav) return;
    lastFocus = doc.activeElement;
    nav.classList.add('is-open');
    nav.setAttribute('role', 'dialog');
    nav.setAttribute('aria-modal', 'true');
    if (scrim) scrim.classList.add('is-open');
    if (menuButton) menuButton.setAttribute('aria-expanded', 'true');
    root.style.overflow = 'hidden';
    nav.addEventListener('keydown', drawerKeys);
    var close = qs('[data-t-menu-close]', nav);
    if (close) close.focus();
  }
  function closeDrawer() {
    if (!nav || !nav.classList.contains('is-open')) return;
    nav.classList.remove('is-open');
    nav.removeAttribute('role');
    nav.removeAttribute('aria-modal');
    if (scrim) scrim.classList.remove('is-open');
    if (menuButton) menuButton.setAttribute('aria-expanded', 'false');
    root.style.overflow = '';
    nav.removeEventListener('keydown', drawerKeys);
    if (lastFocus) lastFocus.focus();
  }
  if (menuButton) menuButton.addEventListener('click', openDrawer);
  qsa('[data-t-menu-close]').forEach(function (b) { b.addEventListener('click', closeDrawer); });
  if (scrim) scrim.addEventListener('click', closeDrawer);
  desktop.addEventListener('change', function () { closeDrawer(); closeAllItems(); });

  /* ---------- search overlay ---------- */
  var searchOpeners = qsa('[data-t-search-open]');
  function searchKeys(e) {
    if (e.key === 'Escape') closeSearch();
    else trapFocus(search, e);
  }
  function openSearch() {
    if (!search) return;
    lastFocus = doc.activeElement;
    search.classList.add('is-open');
    search.setAttribute('aria-hidden', 'false');
    searchOpeners.forEach(function (b) { b.setAttribute('aria-expanded', 'true'); });
    search.addEventListener('keydown', searchKeys);
    var input = qs('input[type="text"], input[type="search"]', search);
    if (input) setTimeout(function () { input.focus(); }, 60);
  }
  function closeSearch() {
    if (!search || !search.classList.contains('is-open')) return;
    search.classList.remove('is-open');
    search.setAttribute('aria-hidden', 'true');
    searchOpeners.forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    search.removeEventListener('keydown', searchKeys);
    if (lastFocus) lastFocus.focus();
  }
  searchOpeners.forEach(function (b) { b.addEventListener('click', openSearch); });
  qsa('[data-t-search-close]').forEach(function (b) { b.addEventListener('click', closeSearch); });

  doc.addEventListener('keydown', function (e) {
    // Escape also closes the search panel when focus sits in a search plugin's own overlay (Cartenvo Search).
    if (e.key === 'Escape' && search && search.classList.contains('is-open') && !search.contains(e.target)) closeSearch();
    if (e.key === 'Escape' && nav && isBar() && nav.querySelector('.t-nav__item.is-open')) {
      var open = nav.querySelector('.t-nav__item.is-open');
      closeAllItems();
      var t = qs('.t-nav__toggle', open);
      if (t) t.focus();
    }
  });

  /* ---------- product cards (every page that lists products) ---------- */
  // The clicked card's image gets the view-transition name the product page gives its main image (morph, spec §3.3).
  var VT_NAME = 't-product-image';
  function clearTransitionNames() {
    qsa('[data-t-vt]').forEach(function (img) { img.style.viewTransitionName = ''; });
  }
  doc.addEventListener('click', function (e) {
    var link = e.target.closest('.t-card a[href]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var img = qs('[data-t-vt]', link.closest('.t-card'));
    if (!img) return;
    clearTransitionNames();
    img.style.viewTransitionName = VT_NAME;
  });
  window.addEventListener('pageshow', clearTransitionNames);

  // Swatches: hovering one shows that option's picture on the card.
  doc.addEventListener('mouseover', function (e) {
    var dot = e.target.closest('.t-dot[data-swap]');
    if (!dot || !dot.getAttribute('data-swap')) return;
    var img = qs('.t-card__img', dot.closest('.t-card'));
    if (!img) return;
    if (!img.hasAttribute('data-orig')) img.setAttribute('data-orig', img.getAttribute('src'));
    img.setAttribute('src', dot.getAttribute('data-swap'));
    img.closest('.t-card').classList.add('is-swapped');
  });
  doc.addEventListener('mouseout', function (e) {
    var list = e.target.closest('.t-card__swatches');
    if (!list || list.contains(e.relatedTarget)) return;
    var card = list.closest('.t-card');
    var img = qs('.t-card__img', card);
    if (img && img.hasAttribute('data-orig')) img.setAttribute('src', img.getAttribute('data-orig'));
    card.classList.remove('is-swapped');
  });

  /* ---------- header counters: nopCommerce writes "(3)"; the badge shows 3 and hides at 0 ---------- */
  function normalizeCount(el) {
    var n = parseInt((el.textContent || '').replace(/[^0-9]/g, ''), 10) || 0;
    if (el.getAttribute('data-count') !== String(n)) {
      el.setAttribute('data-count', String(n));
      el.textContent = n > 99 ? '99+' : String(n);
    }
  }
  qsa('[data-t-count]').forEach(function (el) {
    normalizeCount(el);
    new MutationObserver(function () { normalizeCount(el); }).observe(el, { childList: true, characterData: true, subtree: true });
  });

  /* ---------- announcement bar (Theme Manager): messages take turns (not with reduced motion), arrows, close ---------- */
  qsa('[data-t-announce]').forEach(function (bar) {
    if (bar.hidden) return;
    var msgs = qsa('.t-announce__msg', bar), current = 0, timer = null, paused = false;
    var show = function (n) {
      msgs[current].hidden = true;
      msgs[current].classList.remove('is-active');
      current = (n + msgs.length) % msgs.length;
      msgs[current].hidden = false;
      msgs[current].classList.add('is-active');
    };
    var start = function () {
      clearInterval(timer);
      if (msgs.length > 1 && !reduceMotion.matches) {
        timer = setInterval(function () { if (!paused && !doc.hidden) show(current + 1); }, 6000);
      }
    };
    bar.addEventListener('click', function (e) {
      var step = e.target.closest('[data-t-announce-step]');
      if (step) { show(current + parseInt(step.getAttribute('data-t-announce-step'), 10)); start(); return; }
      if (e.target.closest('[data-t-announce-close]')) {
        bar.hidden = true;
        clearInterval(timer);
        try { window.localStorage.setItem('terrace:announce', bar.getAttribute('data-key')); } catch (err) { }
      }
    });
    bar.addEventListener('mouseenter', function () { paused = true; });
    bar.addEventListener('mouseleave', function () { paused = false; });
    bar.addEventListener('focusin', function () { paused = true; });
    bar.addEventListener('focusout', function () { paused = false; });
    start();
  });
  /* ---------- product rails: rows of cards that scroll sideways, with previous/next on wide screens ---------- */
  // Related, also purchased and recently viewed (product page) and the homepage's product rows.
  qsa('[data-t-rail]').forEach(function (rail) {
    var track = qs('[data-t-rail-track]', rail);
    var arrows = qs('[data-t-rail-arrows]', rail);
    if (!track || !arrows) return;
    var prev = qs('[data-t-rail-prev]', rail), next = qs('[data-t-rail-next]', rail);
    var update = function () {
      var max = track.scrollWidth - track.clientWidth;
      arrows.hidden = max < 4;
      var x = Math.abs(track.scrollLeft);
      prev.disabled = x < 4;
      next.disabled = x > max - 4;
    };
    var page = function (dir) {
      var rtl = getComputedStyle(track).direction === 'rtl';
      track.scrollBy({ left: dir * track.clientWidth * 0.9 * (rtl ? -1 : 1), behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    };
    prev.addEventListener('click', function () { page(-1); });
    next.addEventListener('click', function () { page(1); });
    track.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  });
  /* ---------- empty states: nopCommerce's "no data" messages get a way on (the button is in _Root's template) ---------- */
  var emptyNext = document.getElementById('t-empty-next');
  if (emptyNext && !document.documentElement.classList.contains('html-shopping-cart-page')) {
    qsa('.t-page .no-data, .t-page .search-results > .no-result').forEach(function (box) {
      if (!qs('.t-empty__actions', box)) box.appendChild(emptyNext.content.cloneNode(true));
    });
  }
})();
