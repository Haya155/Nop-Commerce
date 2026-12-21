/*
  Terrace homepage (spec §5.5): hero slideshow, best-seller tabs, lookbook hotspots, before/after slider, newsletter
  form and hero videos; since phase 8 also the category links' picture, the moving text and the countdown. Plain JavaScript; loaded by Views/Home/Index on the homepage only. Every section works without
  it: the first slide shows, every tab's products show under a heading, the lookbook's products are listed, the
  slider sits at its start position.
*/
(function () {
  'use strict';

  var doc = document;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function qs(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qsa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  // Keep the hero usable when the Terrace section data contains a hero slide but no video element.
  // The file is part of the storefront and this fallback never replaces an existing configured video.
  function ensureHeroVideo(hero) {
    if (!hero || qs('video[data-t-video]', hero)) return;
    var slide = qs('[data-t-slide]', hero) || hero;
    var media = qs('.t-hero__media', slide);
    if (!media) {
      media = doc.createElement('div');
      media.className = 't-hero__media';
      slide.insertBefore(media, slide.firstChild);
    }
    media.style.position = 'absolute';
    media.style.inset = '0';
    media.style.width = '100%';
    media.style.height = '100%';
    media.style.overflow = 'hidden';
    var video = doc.createElement('video');
    video.setAttribute('data-t-video', '');
    video.setAttribute('muted', '');
    video.muted = true;
    video.autoplay = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('aria-hidden', 'true');
    video.style.display = 'block';
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.objectFit = 'cover';
    video.style.objectPosition = 'center center';
    var source = doc.createElement('source');
    source.src = '/videos/hero.mp4';
    source.type = 'video/mp4';
    video.appendChild(source);
    media.appendChild(video);
  }

  /* ---------------------------------------------------------------- hero slideshow ---------------------------------------------------------------- */
  // Arrows, dots and a pause button; slides change every 7 s unless the visitor pauses, hovers, focuses inside, the
  // tab is hidden or motion is reduced (then it never moves by itself; WCAG 2.2.2).
  function initHero(hero) {
    var slides = qsa('[data-t-slide]', hero);
    var controls = qs('[data-t-hero-controls]', hero);
    if (slides.length < 2 || !controls) return;
    controls.hidden = false;
    var dots = qsa('[data-t-hero-dot]', hero);
    var pause = qs('[data-t-hero-pause]', hero);
    var current = 0, timer = null, held = false, stopped = !hero.hasAttribute('data-autoplay') || reduceMotion.matches;

    var show = function (n) {
      slides[current].classList.remove('is-active');
      slides[current].setAttribute('aria-hidden', 'true');
      current = (n + slides.length) % slides.length;
      slides[current].classList.add('is-active');
      slides[current].removeAttribute('aria-hidden');
      dots.forEach(function (d, i) { if (i === current) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
      playVideos(hero);
    };
    slides.forEach(function (s, i) { if (i) s.setAttribute('aria-hidden', 'true'); });
    var tick = function () { if (!held && !doc.hidden) show(current + 1); };
    var start = function () { clearInterval(timer); if (!stopped) timer = setInterval(tick, 7000); };
    var setPaused = function (on) {
      stopped = on;
      if (pause) {
        pause.setAttribute('aria-pressed', on ? 'true' : 'false');
        pause.setAttribute('aria-label', pause.getAttribute(on ? 'data-play' : 'data-pause'));
        var use = qs('use', pause);
        if (use) use.setAttribute('href', use.getAttribute('href').replace(/#.*$/, on ? '#play' : '#pause'));
      }
      start();
    };

    qs('[data-t-hero-prev]', hero).addEventListener('click', function () { show(current - 1); start(); });
    qs('[data-t-hero-next]', hero).addEventListener('click', function () { show(current + 1); start(); });
    dots.forEach(function (d) { d.addEventListener('click', function () { show(parseInt(d.getAttribute('data-t-hero-dot'), 10)); start(); }); });
    if (pause) {
      if (reduceMotion.matches) setPaused(true);
      pause.addEventListener('click', function () { setPaused(!stopped); });
    }
    hero.addEventListener('mouseenter', function () { held = true; });
    hero.addEventListener('mouseleave', function () { held = false; });
    hero.addEventListener('focusin', function () { held = true; });
    hero.addEventListener('focusout', function (e) { if (!hero.contains(e.relatedTarget)) held = false; });

    // swipe on touch screens
    var x0 = null;
    hero.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    hero.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) < 40) return;
      var rtl = getComputedStyle(hero).direction === 'rtl';
      show(current + ((dx < 0) !== rtl ? 1 : -1));
      start();
    }, { passive: true });
    start();
  }

  // Background videos play (muted) only in the active slide, in view, and without reduced motion.
  function playVideos(root) {
    qsa('video[data-t-video]', root).forEach(function (video) {
      var slide = video.closest('[data-t-slide]');
      var active = !slide || slide.classList.contains('is-active');
      if (active && !reduceMotion.matches) { var p = video.play(); if (p && p.catch) p.catch(function () { }); }
      else video.pause();
    });
  }

  /* ---------------------------------------------------------------- tabs ---------------------------------------------------------------- */
  // WAI-ARIA tabs: arrow keys, Home and End move between tabs (automatic activation).
  function initTabs(section) {
    var list = qs('[data-t-tablist]', section);
    if (!list) return;
    var tabs = qsa('[role="tab"]', list);
    var panels = tabs.map(function (tab) { return doc.getElementById(tab.getAttribute('aria-controls')); });
    var select = function (i, focus) {
      tabs.forEach(function (tab, j) {
        var on = i === j;
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        panels[j].hidden = !on;
      });
      if (focus) tabs[i].focus();
      window.dispatchEvent(new Event('resize'));
    };
    panels.forEach(function (panel, i) {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tabs[i].id);
      panel.tabIndex = -1;
    });
    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { select(i, false); });
      tab.addEventListener('keydown', function (e) {
        var rtl = getComputedStyle(list).direction === 'rtl';
        var next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
        if (next) { e.preventDefault(); select((i + next + tabs.length) % tabs.length, true); }
        else if (e.key === 'Home') { e.preventDefault(); select(0, true); }
        else if (e.key === 'End') { e.preventDefault(); select(tabs.length - 1, true); }
      });
    });
    list.hidden = false;
    section.classList.add('is-ready');
    select(0, false);
  }

  /* ---------------------------------------------------------------- lookbook ---------------------------------------------------------------- */
  // A hotspot opens its product card (one at a time); Escape or a click elsewhere closes it and focus goes back.
  function initLook(look) {
    var dots = qsa('[data-t-look-dot]', look);
    var openDot = null;
    var close = function (focus) {
      if (!openDot) return;
      var card = doc.getElementById(openDot.getAttribute('aria-controls'));
      card.hidden = true;
      openDot.setAttribute('aria-expanded', 'false');
      if (focus) openDot.focus();
      openDot = null;
    };
    dots.forEach(function (dot) {
      dot.hidden = false;
      dot.addEventListener('click', function (e) {
        e.stopPropagation();
        var same = openDot === dot;
        close(false);
        if (same) return;
        var card = doc.getElementById(dot.getAttribute('aria-controls'));
        card.hidden = false;
        // The server picks a side from the hotspot's position; flip it when the card would still leave the screen.
        var gap = 8, box = card.getBoundingClientRect(), rtl = getComputedStyle(card).direction === 'rtl';
        var past = rtl ? box.left < gap : box.right > doc.documentElement.clientWidth - gap;
        var before = rtl ? box.right > doc.documentElement.clientWidth - gap : box.left < gap;
        if (past && !card.classList.contains('is-end')) card.classList.add('is-end');
        else if (before && card.classList.contains('is-end')) card.classList.remove('is-end');
        dot.setAttribute('aria-expanded', 'true');
        openDot = dot;
        var link = qs('a.t-mini__name', card);
        if (link && e.detail === 0) link.focus();
      });
    });
    doc.addEventListener('click', function (e) { if (openDot && !e.target.closest('[data-t-look-card]')) close(false); });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openDot) close(true); });
    look.addEventListener('focusout', function (e) {
      if (openDot && e.relatedTarget && !e.relatedTarget.closest('[data-t-look-card]') && e.relatedTarget !== openDot) close(false);
    });
  }

  /* ---------------------------------------------------------------- before / after ---------------------------------------------------------------- */
  function initCompare(box) {
    var range = qs('[data-t-ba-range]', box);
    if (!range) return;
    var set = function () { box.style.setProperty('--pos', range.value + '%'); };
    range.addEventListener('input', set);
    set();
  }

  /* ---------------------------------------------------------------- newsletter ---------------------------------------------------------------- */
  // nopCommerce's SubscribeNewsletter answers with { Success, Result }; the answer shows in place.
  function initNewsletter(form) {
    var result = qs('[data-t-news-result]', form);
    var input = qs('input[type="email"]', form);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!input.value.trim()) { input.focus(); return; }
      var button = qs('button[type="submit"]', form);
      button.disabled = true;
      fetch(form.action, { method: 'POST', body: new FormData(form), credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          result.textContent = data.Result || data.result || '';
          result.classList.toggle('is-error', !(data.Success || data.success));
          if (data.Success || data.success) input.value = '';
        })
        .catch(function () { result.textContent = ''; form.submit(); })
        .then(function () { button.disabled = false; });
    });
  }

  /* ---------------------------------------------------------------- category links ---------------------------------------------------------------- */
  // The picture beside the list follows the link under the pointer or with focus.
  function initCategoryLinks(section) {
    var pics = qsa('[data-t-clink-pic]', section);
    var show = function (i) { pics.forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-t-clink-pic') === i); }); };
    qsa('[data-t-clink]', section).forEach(function (link) {
      var i = link.getAttribute('data-t-clink');
      link.addEventListener('mouseenter', function () { show(i); });
      link.addEventListener('focus', function () { show(i); });
    });
  }

  /* ---------------------------------------------------------------- moving text ---------------------------------------------------------------- */
  // Moves only here (never without script or with reduced motion); the pause button stops it for good (WCAG 2.2.2).
  function initMarquee(section) {
    var pause = qs('[data-t-marquee-pause]', section);
    var set = function () { section.classList.toggle('is-moving', !reduceMotion.matches); if (pause) pause.hidden = reduceMotion.matches; };
    set();
    reduceMotion.addEventListener && reduceMotion.addEventListener('change', set);
    if (!pause) return;
    pause.addEventListener('click', function () {
      var on = !section.classList.contains('is-paused');
      section.classList.toggle('is-paused', on);
      pause.setAttribute('aria-pressed', on ? 'true' : 'false');
      pause.setAttribute('aria-label', pause.getAttribute(on ? 'data-play' : 'data-pause'));
      var use = qs('use', pause);
      if (use) use.setAttribute('href', use.getAttribute('href').replace(/#.*$/, on ? '#play' : '#pause'));
    });
  }

  /* ---------------------------------------------------------------- countdown ---------------------------------------------------------------- */
  // Days, hours, minutes and seconds to the end (the end date stays in the page as text); at the end the "after" text.
  function initCountdown(section) {
    var end = Date.parse(section.getAttribute('data-t-countdown'));
    var timer = qs('[data-t-cd-timer]', section);
    if (isNaN(end) || !timer) return;
    var nums = {};
    qsa('[data-t-cd-num]', timer).forEach(function (n) { nums[n.getAttribute('data-t-cd-num')] = n; });
    var pad = function (v) { return v < 10 ? '0' + v : String(v); };
    var id = null;
    var tick = function () {
      var left = Math.max(0, Math.floor((end - Date.now()) / 1000));
      if (left === 0) {
        clearInterval(id);
        timer.hidden = true;
        var ends = qs('[data-t-cd-ends]', section), after = qs('[data-t-cd-after]', section);
        if (ends) ends.hidden = true;
        if (after && after.textContent.trim()) after.hidden = false;
        return;
      }
      nums.d.textContent = pad(Math.floor(left / 86400));
      nums.h.textContent = pad(Math.floor(left % 86400 / 3600));
      nums.m.textContent = pad(Math.floor(left % 3600 / 60));
      nums.s.textContent = pad(left % 60);
      timer.hidden = false;
    };
    tick();
    if (end > Date.now()) id = setInterval(tick, 1000);
  }

  /* ---------------------------------------------------------------- header over the hero ---------------------------------------------------------------- */
  // The hero slides under the header by the header's real height (a logo picture can make it taller).
  function headerHeight() {
    var root = doc.documentElement;
    var header = qs('[data-t-header]');
    if (!header || !root.classList.contains('t-hdr-over')) return;
    var set = function () { if (!header.classList.contains('is-scrolled')) root.style.setProperty('--t-header-h', header.offsetHeight + 'px'); };
    set();
    window.addEventListener('resize', set);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(set);
  }

  function init() {
    headerHeight();
  qsa('.t-hero').forEach(function (hero) { ensureHeroVideo(hero); });
  qsa('[data-t-hero="slides"]').forEach(initHero);
    qsa('.t-hero').forEach(playVideos);
    qsa('[data-t-tabs]').forEach(initTabs);
    qsa('[data-t-look]').forEach(initLook);
    qsa('[data-t-ba]').forEach(initCompare);
    qsa('[data-t-news]').forEach(initNewsletter);
    qsa('[data-t-clinks]').forEach(initCategoryLinks);
    qsa('[data-t-marquee]').forEach(initMarquee);
    qsa('[data-t-countdown]').forEach(initCountdown);
    reduceMotion.addEventListener && reduceMotion.addEventListener('change', function () { qsa('.t-hero').forEach(playVideos); });
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})();
