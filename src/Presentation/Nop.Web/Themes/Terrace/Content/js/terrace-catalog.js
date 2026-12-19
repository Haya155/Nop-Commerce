/*
  Terrace catalog pages (category, manufacturer, search, vendor, tag …): filters, active-filter chips, the filter
  bottom sheet, grid columns, skeleton loading and "Load more".

  It works through nopCommerce's own CatalogProducts object (public.catalogproducts.js): filters add their parameters
  in its "before" event and read the new results in "loaded", exactly as DefaultClean's inline scripts did, so
  plugins that hook the same events keep working, and 4.70 (GET) and 4.80+ (POST + antiforgery) need no branches.
  "Load more" asks CatalogProducts for the next page and puts the cards already shown back in front of it.
  Without JavaScript the filter panel submits as a plain GET form and the numbered pager stays (crawlers, no-JS).
*/
var TerraceCatalog = (function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var desktop = window.matchMedia('(min-width: 64rem)');

  function qs(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qsa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function fmt(text) {
    var args = arguments;
    return String(text).replace(/\{(\d)\}/g, function (m, i) { return args[+i + 1]; });
  }

  var products, toolbar, filters, anchor, appending = null, started = false;

  /* ---------- price ---------- */
  function price() {
    var box = qs('[data-t-price]');
    if (!box) return null;
    var fromInput = qs('[data-t-price-from]', box), toInput = qs('[data-t-price-to]', box);
    return {
      box: box,
      range: qs('.t-range', box),
      min: +box.getAttribute('data-min'),
      max: +box.getAttribute('data-max'),
      fromInput: fromInput,
      toInput: toInput,
      fromField: qs('[data-t-price-from-field]', box),
      toField: qs('[data-t-price-to-field]', box),
      from: +fromInput.value,
      to: +toInput.value
    };
  }
  function paintPrice(p) {
    var span = p.max - p.min || 1;
    p.range.style.setProperty('--f', String((p.from - p.min) / span));
    p.range.style.setProperty('--t', String((p.to - p.min) / span));
    p.fromInput.value = p.from; p.toInput.value = p.to;
    p.fromField.value = p.from; p.toField.value = p.to;
    // the lower thumb must stay reachable when both sit at the top end
    p.fromInput.style.zIndex = p.from >= p.max - (p.max - p.min) * 0.05 ? 3 : '';
  }
  function setPrice(from, to) {
    var p = price();
    if (!p) return;
    from = Math.max(p.min, Math.min(isNaN(from) ? p.min : from, p.max));
    to = Math.max(p.min, Math.min(isNaN(to) ? p.max : to, p.max));
    if (from > to) { var t = from; from = to; to = t; }
    p.from = from; p.to = to;
    paintPrice(p);
  }
  function priceActive(p) { return p && (p.from > p.min || p.to < p.max); }

  /* ---------- active filters and chips ---------- */
  function activeFilters() {
    var list = [];
    var p = price();
    if (priceActive(p)) list.push({ key: 'price', label: p.from + ' – ' + p.to });
    qsa('[data-t-spec]:checked').forEach(function (el) { list.push({ key: 'spec:' + el.getAttribute('data-option-id'), label: el.getAttribute('data-label') }); });
    qsa('[data-t-ms]:checked').forEach(function (el) { list.push({ key: 'ms:' + el.getAttribute('data-manufacturer-id'), label: el.getAttribute('data-label') }); });
    return list;
  }
  function icon(href) {
    var svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 't-icon');
    svg.setAttribute('aria-hidden', 'true');
    var use = doc.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', href);
    svg.appendChild(use);
    return svg;
  }
  function renderChips() {
    var list = activeFilters();
    qsa('[data-t-chips]').forEach(function (box) {
      var remove = box.getAttribute('data-remove') || '{0}';
      var iconHref = box.getAttribute('data-icon');
      box.textContent = '';
      list.forEach(function (chip) {
        var b = doc.createElement('button');
        b.type = 'button';
        b.className = 't-chip';
        b.setAttribute('data-t-remove', chip.key);
        b.setAttribute('aria-label', fmt(remove, chip.label));
        var s = doc.createElement('span');
        s.textContent = chip.label;
        b.appendChild(s);
        if (iconHref) b.appendChild(icon(iconHref));
        box.appendChild(b);
      });
      var clear = doc.createElement('button');
      clear.type = 'button';
      clear.className = 't-chip t-chip--clear';
      clear.setAttribute('data-t-clear', '');
      clear.textContent = box.getAttribute('data-clear');
      box.appendChild(clear);
      box.hidden = list.length === 0;
    });
    qsa('[data-t-active-count]').forEach(function (el) { el.textContent = list.length ? String(list.length) : ''; });
  }

  function reload() {
    renderChips();
    window.CatalogProducts.getProducts();
  }
  function removeFilter(key) {
    if (key === 'price') {
      var p = price();
      if (p) setPrice(p.min, p.max);
    } else {
      var parts = key.split(':');
      var input = parts[0] === 'spec'
        ? qs('[data-t-spec][data-option-id="' + parts[1] + '"]')
        : qs('[data-t-ms][data-manufacturer-id="' + parts[1] + '"]');
      if (input) input.checked = false;
    }
    reload();
  }
  function clearAll() {
    qsa('[data-t-spec]:checked, [data-t-ms]:checked').forEach(function (el) { el.checked = false; });
    var p = price();
    if (p) setPrice(p.min, p.max);
    reload();
  }

  /* ---------- counts ---------- */
  function updateCounts() {
    var results = qs('[data-t-results]', products);
    if (!results) return;
    var total = +results.getAttribute('data-total') || 0;
    if (toolbar) {
      var count = qs('[data-t-total-text]', toolbar);
      if (count) count.textContent = fmt(toolbar.getAttribute(total === 1 ? 'data-count-one' : 'data-count-many'), total);
    }
    qsa('[data-t-apply]').forEach(function (b) { b.textContent = fmt(b.getAttribute('data-text'), total); });
  }

  /* ---------- grid columns: always the grid, with the Theme Manager's products per row (no visitor switch) ---------- */
  function paintDensity() {
    if (!products) return;
    var sidebar = !!products.closest('.has-filters');
    products.setAttribute('data-density-lg', products.getAttribute('data-default-lg') || (sidebar ? '3' : '4'));
    products.setAttribute('data-density-sm', '2');
  }

  /* ---------- filter sheet (below 64rem) ---------- */
  var lastFocus = null;
  function sheetKeys(e) {
    if (e.key === 'Escape') closeSheet();
    else if (window.Terrace && window.Terrace.trapFocus) window.Terrace.trapFocus(filters, e);
  }
  function openSheet() {
    if (!filters) return;
    if (desktop.matches) {
      // the sidebar is already on screen: take focus there
      var first = qs('summary, input', filters);
      if (first) first.focus();
      return;
    }
    lastFocus = doc.activeElement;
    filters.classList.add('is-open');
    filters.setAttribute('role', 'dialog');
    filters.setAttribute('aria-modal', 'true');
    qsa('[data-t-filters-scrim]').forEach(function (s) { s.classList.add('is-open'); });
    qsa('[data-t-filters-open]').forEach(function (b) { b.setAttribute('aria-expanded', 'true'); });
    root.style.overflow = 'hidden';
    filters.addEventListener('keydown', sheetKeys);
    var close = qs('.t-filters__close', filters);
    if (close) close.focus();
  }
  function closeSheet() {
    if (!filters || !filters.classList.contains('is-open')) return;
    filters.classList.remove('is-open');
    filters.removeAttribute('role');
    filters.removeAttribute('aria-modal');
    qsa('[data-t-filters-scrim]').forEach(function (s) { s.classList.remove('is-open'); });
    qsa('[data-t-filters-open]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    root.style.overflow = '';
    filters.removeEventListener('keydown', sheetKeys);
    if (lastFocus) lastFocus.focus();
  }

  /* ---------- where nopCommerce scrolls after loading ---------- */
  // nopCommerce scrolls to ".center-2 .page" after every load. Terrace's pages put a zero-height ".page" anchor
  // above the toolbar; it is moved so that scroll goes to the toolbar only when the visitor is below it, and nowhere
  // when appending ("Load more").
  function placeAnchor(stay) {
    if (!anchor) return;
    anchor.style.top = '0px';
    var natural = anchor.getBoundingClientRect().top + window.pageYOffset;
    var header = qs('[data-t-header]');
    var offset = (header ? header.offsetHeight : 0) + 16;
    var target = stay ? window.pageYOffset : Math.min(window.pageYOffset, natural - offset);
    anchor.style.top = (target - natural) + 'px';
  }

  function setLoading(on) {
    if (!products) return;
    products.classList.toggle('is-loading', on);
    if (on) products.setAttribute('aria-busy', 'true');
    else products.removeAttribute('aria-busy');
  }

  /* ---------- requests ---------- */
  function onBefore(e) {
    var b = e.payload.urlBuilder;
    var specs = qsa('[data-t-spec]:checked').map(function (el) { return el.getAttribute('data-option-id'); });
    if (specs.length) b.addParameter('specs', specs.join(','));
    var ms = qsa('[data-t-ms]:checked').map(function (el) { return el.getAttribute('data-manufacturer-id'); });
    if (ms.length) b.addParameter('ms', ms.join(','));
    var p = price();
    if (priceActive(p)) b.addParameter('price', p.from + '-' + p.to);
    var order = qs('#products-orderby');
    if (order) b.addParameter('orderby', order.value);
    var size = qs('#products-pagesize');
    if (size) b.addParameter('pagesize', size.value);
    b.addParameter('viewmode', 'grid');

    placeAnchor(!!appending);
    if (!appending) setLoading(true);
  }
  function onLoaded() {
    setLoading(false);
    if (appending) {
      var grid = qs('[data-t-grid]', products);
      if (grid) {
        var first = grid.firstChild;
        appending.items.forEach(function (item) { grid.insertBefore(item, first); });
        var next = grid.children[appending.items.length];
        var link = next && qs('.t-card__title a', next);
        if (link) link.focus({ preventScroll: true });
      }
      // nopCommerce wrote ?pagenumber=N into the address; going back to it would show page N alone
      window.history.replaceState(window.history.state, '', appending.url);
      appending = null;
    }
    updateCounts();
    renderChips();
    paintDensity();
  }
  function onError() {
    setLoading(false);
    if (appending) {
      appending = null;
      qsa('[data-t-loadmore]').forEach(function (b) { b.disabled = false; b.classList.remove('is-busy'); });
    }
  }

  /* ---------- wiring ---------- */
  function onClick(e) {
    var t = e.target;
    var el;
    if ((el = t.closest('[data-t-remove]'))) { removeFilter(el.getAttribute('data-t-remove')); return; }
    if (t.closest('[data-t-clear]')) { e.preventDefault(); clearAll(); return; }
    if (t.closest('[data-t-filters-open]')) { openSheet(); return; }
    if (t.closest('[data-t-filters-close], [data-t-filters-scrim]')) { closeSheet(); return; }
    if ((el = t.closest('[data-t-loadmore]'))) {
      var grid = qs('[data-t-grid]', products);
      if (!grid || appending) return;
      appending = { items: Array.prototype.slice.call(grid.children), url: window.location.href };
      el.disabled = true;
      el.classList.add('is-busy');
      window.CatalogProducts.getProducts(+el.getAttribute('data-next'));
      return;
    }
    if ((el = t.closest('[data-page]')) && products && products.contains(el) && products.getAttribute('data-ajax') === 'true') {
      e.preventDefault();
      window.CatalogProducts.getProducts(el.getAttribute('data-page'));
    }
  }

  function onChange(e) {
    var t = e.target;
    if (t.matches('[data-t-spec], [data-t-ms]')) { reload(); return; }
    if (t.matches('[data-t-price-from], [data-t-price-to]')) { reload(); return; }
    if (t.matches('[data-t-price-from-field], [data-t-price-to-field]')) {
      var p = price();
      setPrice(parseFloat(p.fromField.value), parseFloat(p.toField.value));
      reload();
      return;
    }
    if (t.matches('#products-orderby, #products-pagesize')) window.CatalogProducts.getProducts();
  }

  function onInput(e) {
    var t = e.target;
    if (!t.matches('[data-t-price-from], [data-t-price-to]')) return;
    var p = price();
    var from = +p.fromInput.value, to = +p.toInput.value;
    // the thumbs can't cross: the one being moved stops at the other
    if (from > to) {
      if (t === p.fromInput) from = to; else to = from;
    }
    p.from = from; p.to = to;
    paintPrice(p);
  }

  function clamp() {
    qsa('[data-t-clamp]').forEach(function (box) {
      var body = qs('.t-clamp__body', box), btn = qs('.t-clamp__toggle', box);
      if (!body || !btn) return;
      if (body.scrollHeight > body.clientHeight + 2) btn.hidden = false;
      btn.addEventListener('click', function () {
        var open = box.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.textContent = btn.getAttribute(open ? 'data-less' : 'data-more');
      });
    });
  }

  function init() {
    if (started || !window.CatalogProducts || !window.jQuery) return;
    started = true;
    products = qs('[data-t-products]');
    toolbar = qs('[data-t-toolbar]');
    filters = qs('[data-t-filters]');
    anchor = qs('.t-scroll-anchor');

    var $cp = window.jQuery(window.CatalogProducts);
    $cp.on('before', onBefore);
    $cp.on('loaded', onLoaded);
    $cp.on('error', onError);

    doc.addEventListener('click', onClick);
    qsa('[data-t-filters-form]').forEach(function (form) {
      form.addEventListener('submit', function (e) { e.preventDefault(); });
    });
    doc.addEventListener('change', onChange);
    doc.addEventListener('input', onInput);
    desktop.addEventListener('change', closeSheet);

    var p = price();
    if (p) paintPrice(p);
    renderChips();
    paintDensity();
    clamp();
  }

  return { init: init, reload: reload };
})();
