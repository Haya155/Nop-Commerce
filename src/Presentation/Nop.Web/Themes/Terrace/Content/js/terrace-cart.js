/*
  Terrace cart drawer, cart page and checkout (phase 3, spec §5.6–5.7). Plain JavaScript, no dependencies.

  Drawer: the cart icon and every successful add to cart (nopCommerce's AjaxCart) open it instead of going to the cart
  page or showing the bar notification. Quantity changes and removals post nopCommerce's own cart form (fetched from
  the cart page once, then taken from each response), so checkout attributes, antiforgery and nopCommerce's own
  validation all apply; the response is the cart page, whose drawer body replaces this one. A removal waits five
  seconds behind an "Undo" toast before it is sent (on leaving the page it goes with sendBeacon).

  Cart page: the discount and gift card boxes fold, the −/+ boxes become buttons. Checkout: the order summary is open
  on wide screens and folded on phones; the one-page checkout reloads it after the shipping and payment steps.
*/
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var desktop = window.matchMedia('(min-width: 64rem)');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function qs(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qsa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function parse(html) { return new DOMParser().parseFromString(html, 'text/html'); }
  function text(html) { var d = doc.createElement('div'); d.innerHTML = html || ''; return (d.textContent || '').trim(); }

  /* ================================================================ drawer ================================================================ */
  var dialog = qs('[data-t-cart]');
  var onCartPage = root.classList.contains('html-shopping-cart-page');

  function initDrawer() {
    if (!dialog || typeof dialog.showModal !== 'function' || !qs('#flyout-cart', dialog)) return;

    var link = doc.getElementById('topcartlink');
    var status = qs('[data-t-cart-status]', dialog);
    var toast = qs('[data-t-cart-toast]', dialog);
    var cartUrl = dialog.getAttribute('data-cart-url');
    var opener = null;
    var form = null;          // nopCommerce's cart form (detached), from the last response
    var queue = Promise.resolve();
    var pending = {};         // item id -> quantity waiting to be sent
    var pendingTimer = 0;
    var removal = null;       // { id, el, timer }
    var lastClick = { el: null, at: 0 }; // Safari doesn't focus a clicked button: remember it to return focus there
    doc.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button, a, input[type="button"], input[type="submit"]');
      if (b && !dialog.contains(b)) lastClick = { el: b, at: Date.now() };
    }, true);

    function body() { return qs('#flyout-cart', dialog); }
    function say(msg) { status.textContent = ''; window.setTimeout(function () { status.textContent = msg; }, 30); }

    function syncCount() {
      var b = body();
      var n = b ? parseInt(b.getAttribute('data-count') || '0', 10) : 0;
      qs('[data-t-cart-count]', dialog).textContent = n > 0 ? '(' + n + ')' : '';
    }

    /* ---- open / close ---- */
    function open(from) {
      syncCount();
      if (dialog.open) return;
      opener = from && from !== doc.body ? from : (Date.now() - lastClick.at < 10000 ? lastClick.el : doc.activeElement);
      root.classList.add('t-locked');
      dialog.showModal();
      window.requestAnimationFrame(function () { dialog.classList.add('is-open'); });
      qs('[data-t-cart-close]', dialog).focus({ preventScroll: true });
      loadForm().catch(function () { });
    }
    function close() {
      if (!dialog.open) return;
      commitRemoval();
      dialog.classList.remove('is-open');
      var done = function () {
        if (dialog.classList.contains('is-open')) return;
        dialog.close();
        root.classList.remove('t-locked');
        if (opener && opener.focus && opener.isConnected) opener.focus({ preventScroll: true });
      };
      if (reduceMotion.matches) done(); else window.setTimeout(done, 280);
    }

    if (link && !onCartPage) {
      link.setAttribute('aria-haspopup', 'dialog');
      link.addEventListener('click', function (e) {
        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open(link);
      });
    }
    dialog.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    // A modal <dialog> lets Tab move on to the browser's own controls; keep it in the drawer like the other sheets.
    dialog.addEventListener('keydown', function (e) { if (window.Terrace && window.Terrace.trapFocus) window.Terrace.trapFocus(dialog, e); });
    dialog.addEventListener('close', function () { dialog.classList.remove('is-open'); root.classList.remove('t-locked'); });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) { close(); return; }
      var t = e.target.closest('button, a');
      if (!t || !dialog.contains(t)) return;
      if (t.hasAttribute('data-t-cart-close')) { close(); return; }
      if (t.hasAttribute('data-t-cart-step')) { step(t); return; }
      if (t.hasAttribute('data-t-cart-remove')) { remove(t.closest('[data-t-cart-item]')); return; }
      if (t.hasAttribute('data-t-cart-undo')) { undo(); return; }
      if (t.hasAttribute('data-t-cart-add') && window.AjaxCart) {
        t.classList.add('is-busy');
        window.AjaxCart.addproducttocart_catalog(t.getAttribute('data-t-cart-add'));
        return;
      }
      if (t.hasAttribute('data-t-cart-go') && (removal || Object.keys(pending).length)) {
        // send what is waiting first, then follow the link
        e.preventDefault();
        var href = t.href;
        flush();
        queue.then(function () { location.href = href; });
      }
    });

    /* ---- nopCommerce's AjaxCart: open the drawer instead of the bar notification after adding to the cart ---- */
    if (window.AjaxCart && typeof window.AjaxCart.success_process === 'function') {
      var original = window.AjaxCart.success_process;
      window.AjaxCart.success_process = function (response) {
        var toCart = response && response.success === true && response.updateflyoutcartsectionhtml && !onCartPage;
        if (!toCart) return original.apply(this, arguments);
        var bar = window.displayBarNotification, popup = window.displayPopupNotification;
        window.displayBarNotification = window.displayPopupNotification = function () { };
        var result;
        try { result = original.apply(this, arguments); }
        finally { window.displayBarNotification = bar; window.displayPopupNotification = popup; }
        form = null; // the cart changed: fetch the form again
        open(doc.activeElement);
        syncCount();
        if (response.message) say(text(response.message));
        var title = qs('#t-cart-title', dialog);
        if (dialog.open && !dialog.contains(doc.activeElement)) title.focus({ preventScroll: true });
        return result;
      };
    }

    /* ---- the cart form ---- */
    function loadForm() {
      if (form) return Promise.resolve(form);
      return fetch(cartUrl, { credentials: 'same-origin' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (html) { form = qs('#shopping-cart-form', parse(html)); return form; });
    }

    function formData(changes) {
      var data = new FormData(form);
      Object.keys(changes.qty).forEach(function (id) { data.set('itemquantity' + id, String(changes.qty[id])); });
      changes.remove.forEach(function (id) { data.append('removefromcart', String(id)); });
      data.set('updatecart', '1');
      return data;
    }

    function post(changes) {
      return loadForm().then(function (f) {
        if (!f) throw new Error('no cart form');
        var b = body();
        b.classList.add('is-busy');
        b.setAttribute('aria-busy', 'true');
        return fetch(f.getAttribute('action') || cartUrl, { method: 'POST', body: formData(changes), credentials: 'same-origin' });
      }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.text();
      }).then(function (html) {
        apply(parse(html), changes);
      }).catch(function () {
        form = null;
        var b = body();
        if (b) { b.classList.remove('is-busy'); b.removeAttribute('aria-busy'); }
        say(dialog.getAttribute('data-failure') || 'Error');
        refresh();
      });
    }

    // Replace the drawer body (and the header count) with the response's; show nopCommerce's line warnings.
    function apply(page, changes) {
      form = qs('#shopping-cart-form', page);
      var next = qs('#flyout-cart', page);
      var current = body();
      if (!next || !current) { location.reload(); return; }
      var oldSub = qs('[data-t-cart-subtotal]', current);
      var oldText = oldSub ? oldSub.textContent : null;
      var hadFocus = current.contains(doc.activeElement) ? doc.activeElement : null;
      var focusKey = hadFocus ? focusPath(hadFocus) : null;
      current.replaceWith(doc.importNode(next, true));
      var b = body();

      var count = qs('.header-links .cart-qty', page);
      var mine = qs('.header-links .cart-qty');
      if (count && mine) mine.textContent = count.textContent;
      syncCount();

      // nopCommerce's warnings for the changed lines (quantity limits, stock …)
      Object.keys(changes.qty).forEach(function (id) {
        var input = page.querySelector('[name="itemquantity' + id + '"]');
        var row = input && input.closest('tr');
        var err = row && row.querySelector('.message-error');
        var line = qs('[data-t-cart-item="' + id + '"] [data-t-cart-warn]', b);
        if (err && line) { line.textContent = err.textContent.trim().replace(/\s+/g, ' '); line.hidden = false; say(line.textContent); }
      });

      var newSub = qs('[data-t-cart-subtotal]', b);
      if (newSub && oldText && oldText !== newSub.textContent) countUp(newSub, oldText, newSub.textContent);
      if (focusKey) restoreFocus(focusKey);
    }

    // Reload the drawer body from the cart page (after an error).
    function refresh() {
      loadForm().then(function () { return fetch(cartUrl, { credentials: 'same-origin' }); })
        .then(function (r) { return r.text(); })
        .then(function (html) { apply(parse(html), { qty: {}, remove: [] }); })
        .catch(function () { });
    }

    function focusPath(el) {
      var item = el.closest('[data-t-cart-item]');
      if (!item) return null;
      return { id: item.getAttribute('data-t-cart-item'), step: el.getAttribute('data-t-cart-step') };
    }
    function restoreFocus(key) {
      var item = qs('[data-t-cart-item="' + key.id + '"]', body());
      var target = item && (key.step ? qs('[data-t-cart-step="' + key.step + '"]', item) : null);
      if (target && target.disabled) target = qs('[data-t-cart-step]:not([disabled])', item);
      (target || qs('#t-cart-title', dialog)).focus({ preventScroll: true });
    }

    /* ---- quantity ---- */
    function step(button) {
      var item = button.closest('[data-t-cart-item]');
      var id = item.getAttribute('data-t-cart-item');
      var out = qs('[data-t-cart-qty]', item);
      var now = pending[id] != null ? pending[id] : parseInt(out.textContent, 10) || 1;
      var next = Math.max(1, now + parseInt(button.getAttribute('data-t-cart-step'), 10));
      if (next === now) return;
      pending[id] = next;
      out.textContent = String(next);
      qs('[data-t-cart-step="-1"]', item).disabled = next <= 1;
      qs('[data-t-cart-warn]', item).hidden = true;
      window.clearTimeout(pendingTimer);
      pendingTimer = window.setTimeout(flush, 450);
    }

    function flush() {
      window.clearTimeout(pendingTimer);
      var changes = { qty: pending, remove: [] };
      pending = {};
      if (removal) {
        window.clearTimeout(removal.timer);
        changes.remove.push(removal.id);
        delete changes.qty[removal.id];
        removal = null;
        hideToast();
      }
      if (!Object.keys(changes.qty).length && !changes.remove.length) return queue;
      queue = queue.then(function () { return post(changes); });
      return queue;
    }

    /* ---- remove with undo ---- */
    function remove(item) {
      if (!item) return;
      if (removal) commitRemoval();
      var id = item.getAttribute('data-t-cart-item');
      item.hidden = true;
      removal = { id: id, el: item, timer: window.setTimeout(commitRemoval, 5000) };
      var msg = (dialog.getAttribute('data-removed') || '{0} removed').replace('{0}', item.getAttribute('data-name') || '');
      qs('[data-t-cart-toast-text]', toast).textContent = msg;
      toast.hidden = false;
      say(msg);
      qs('[data-t-cart-undo]', toast).focus({ preventScroll: true });
    }
    function undo() {
      if (!removal) return;
      window.clearTimeout(removal.timer);
      removal.el.hidden = false;
      var back = qs('[data-t-cart-remove]', removal.el);
      removal = null;
      hideToast();
      if (back) back.focus({ preventScroll: true });
    }
    function hideToast() { toast.hidden = true; }
    function commitRemoval() { if (removal) flush(); }

    // Leaving the page with a removal still waiting: send it anyway.
    window.addEventListener('pagehide', function () {
      if (!removal || !form || !navigator.sendBeacon) return;
      navigator.sendBeacon(form.getAttribute('action') || cartUrl, formData({ qty: pending, remove: [removal.id] }));
      removal = null;
    });

    syncCount();
  }

  /* Subtotal count-up: animate between two prices formatted by nopCommerce, keeping its separators and symbol. */
  function countUp(el, from, to) {
    if (reduceMotion.matches) return;
    var re = /\d[\d.,  ' ]*/;
    var a = from.match(re), b = to.match(re);
    if (!a || !b) return;
    var fmt = describe(b[0]);
    var start = toNumber(a[0], describe(a[0])), end = toNumber(b[0], fmt);
    if (isNaN(start) || isNaN(end) || start === end) return;
    var t0 = performance.now(), dur = 450;
    function frame(now) {
      var p = Math.min(1, (now - t0) / dur);
      var v = start + (end - start) * (1 - Math.pow(1 - p, 3));
      el.textContent = p < 1 ? to.replace(b[0], format(v, fmt)) : to;
      if (p < 1) window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }
  function describe(token) {
    var s = token.trim();
    var m = s.match(/[.,](\d{1,3})$/);
    var dec = m && m[1].length !== 3 ? s.charAt(s.length - m[1].length - 1) : '';
    var decimals = dec ? m[1].length : 0;
    var intPart = dec ? s.slice(0, s.length - decimals - 1) : s;
    var g = intPart.match(/[^\d]/);
    return { dec: dec, decimals: decimals, group: g ? g[0] : '', trail: token.slice(s.length + token.indexOf(s)) };
  }
  function toNumber(token, f) {
    var s = token.trim();
    if (f.group) s = s.split(f.group).join('');
    if (f.dec) s = s.replace(f.dec, '.');
    return parseFloat(s.replace(/[^\d.]/g, ''));
  }
  function format(v, f) {
    var fixed = v.toFixed(f.decimals).split('.');
    var int = fixed[0].replace(/\B(?=(\d{3})+(?!\d))/g, f.group);
    return int + (f.decimals ? f.dec + fixed[1] : '') + f.trail;
  }

  /* ============================================================== cart page ============================================================== */
  function initCartPage() {
    if (!onCartPage) return;
    // Checkout attributes (gift wrapping...) join the cart footer, so on wide screens the footer is one right-hand
    // column: attributes, discount and gift card boxes, totals. The nodes only move; nopCommerce finds them by class.
    var footer = qs('#shopping-cart-form .cart-footer');
    if (footer) {
      var first = footer.firstChild;
      qsa('#shopping-cart-form .cart-options > :is(.checkout-attributes, .selected-checkout-attributes)').forEach(function (el) { footer.insertBefore(el, first); });
      footer.classList.add('t-cart-side');
    }
    // discount and gift card boxes fold (open when they hold a message or an applied code)
    qsa('.order-summary-content :is(.coupon-box, .giftcard-box)').forEach(function (box, i) {
      var title = qs('.title', box);
      if (!title || qs('.t-fold__btn', box)) return;
      var id = 't-fold-' + i;
      var panel = doc.createElement('div');
      panel.className = 't-fold__panel';
      panel.id = id;
      while (title.nextSibling) panel.appendChild(title.nextSibling);
      box.appendChild(panel);
      var button = doc.createElement('button');
      button.type = 'button';
      button.className = 't-fold__btn';
      button.setAttribute('aria-controls', id);
      while (title.firstChild) button.appendChild(title.firstChild);
      title.appendChild(button);
      box.classList.add('t-fold');
      var openNow = !!qs('.message-success, .message-failure, .current-code', panel);
      var set = function (on) { box.classList.toggle('is-open', on); button.setAttribute('aria-expanded', String(on)); panel.hidden = !on; };
      set(openNow);
      button.addEventListener('click', function () { set(button.getAttribute('aria-expanded') !== 'true'); if (!panel.hidden) { var input = qs('input[type="text"]', panel); if (input) input.focus(); } });
    });
    // nopCommerce's −/+ are empty divs: make them reachable and named
    qsa('.order-summary-content .product-quantity .quantity').forEach(function (el) {
      var up = el.classList.contains('up');
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', (dialog && dialog.getAttribute(up ? 'data-qty-more' : 'data-qty-less')) || (up ? '+' : '−'));
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
      });
    });
  }

  /* =============================================================== checkout =============================================================== */
  function initCheckout() {
    var summary = qs('[data-t-summary]');
    if (!summary) return;
    var box = qs('[data-t-summary-box]', summary);
    var fit = function () { box.open = desktop.matches; };
    fit();
    desktop.addEventListener('change', fit);
    qs('summary', box).addEventListener('click', function (e) { if (desktop.matches) e.preventDefault(); });

    // one-page checkout: reload the summary once the shipping method or payment step has been saved
    var checkout = window.Checkout;
    if (!checkout || typeof checkout.gotoSection !== 'function') return;
    var go = checkout.gotoSection;
    checkout.gotoSection = function (section) {
      var r = go.apply(this, arguments);
      if (/payment|confirm/.test(String(section))) reloadSummary(summary);
      return r;
    };
  }
  function reloadSummary(summary) {
    fetch(location.href, { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (html) {
        if (!html) return;
        var fresh = qs('[data-t-summary-body]', parse(html));
        var current = qs('[data-t-summary-body]', summary);
        if (fresh && current) current.replaceWith(doc.importNode(fresh, true));
      })
      .catch(function () { });
  }

  initDrawer();
  initCartPage();
  initCheckout();
})();
