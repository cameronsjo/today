/* Artificer · reading-progress helper.
   The .reading-progress bar (artificer-editorial.css) ships the LOOK; this
   ships the one thing CSS cannot do in every engine: turn the scroll position
   into a share of the article. It writes --reading-progress, 0 to 1, on the bar.

   Usage:
     <div class="reading-progress" data-reading-progress="post" aria-hidden="true"></div>
     <article id="post">…</article>
     ArtificerReading.enhance(barEl);
     ArtificerReading.observe(document);   // auto-enhance every [data-reading-progress] (SPA)

   The attribute names the article's id. Left empty, the bar tracks the whole
   page. It reads the PAGE scroll, not a scrolling pane. The bar has no
   transition: it moves with the reader's own scroll, as a scrollbar does, so
   reduced motion has nothing to turn off. enhance() is idempotent and returns
   a cached handle. */
(function () {
  'use strict';

  // --- pure: how much has been read? (unit-tested, no DOM) -----------------
  // top and height are the article's box, top measured from the viewport's own
  // top edge. 0 while the article starts at or below that edge, 1 once its end
  // is on screen. An article that fits on one screen has no progress to show.
  function progress(top, height, viewport) {
    var distance = height - viewport;
    if (!(distance > 0)) return 0;
    return Math.min(1, Math.max(0, -top / distance));
  }

  var noop = { update: function () {}, destroy: function () {} };

  function enhance(bar) {
    if (!bar) return noop;
    if (bar.__artificerReading) return bar.__artificerReading;
    var frame = 0;

    // Looked up on every pass: a client-side route change can replace the
    // article under a bar that stays.
    function box() {
      var id = bar.getAttribute('data-reading-progress');
      if (id) {
        var el = document.getElementById(id);
        return el ? el.getBoundingClientRect() : { top: 0, height: 0 };
      }
      // scrollHeight, not the root's box: html { height: 100% } would hide the rest.
      return { top: -window.scrollY, height: document.documentElement.scrollHeight };
    }

    function update() {
      var b = box();
      var share = progress(b.top, b.height, document.documentElement.clientHeight);
      bar.style.setProperty('--reading-progress', String(Math.round(share * 1e4) / 1e4));
    }

    function schedule() {
      if (frame) return;
      frame = window.requestAnimationFrame(function () {
        frame = 0;
        if (bar.isConnected) update();
        else destroy(); // the page dropped the bar: drop its listeners too
      });
    }

    // Images, fonts and opened disclosures change the length without a scroll.
    var ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);

    function destroy() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      if (ro) ro.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      delete bar.__artificerReading;
    }

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    if (ro) ro.observe(document.body);
    update();

    var handle = { update: update, destroy: destroy };
    bar.__artificerReading = handle;
    return handle;
  }

  // Auto-enhance every [data-reading-progress] now and on insert (SPA lifecycle,
  // matching ArtificerLog.observe). Returns a disconnect fn.
  function observe(root) {
    root = root || (typeof document !== 'undefined' ? document : null);
    if (!root) return function () {};
    function enhanceIn(scope) {
      if (scope.matches && scope.matches('[data-reading-progress]')) enhance(scope);
      if (scope.querySelectorAll) {
        Array.prototype.forEach.call(scope.querySelectorAll('[data-reading-progress]'), function (el) {
          enhance(el);
        });
      }
    }
    enhanceIn(root);
    if (typeof MutationObserver === 'undefined') return function () {};
    var mo = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        Array.prototype.forEach.call(m.addedNodes || [], function (n) {
          if (n.nodeType === 1) enhanceIn(n);
        });
      });
    });
    mo.observe(root === document ? document.documentElement : root, { childList: true, subtree: true });
    return function () {
      mo.disconnect();
    };
  }

  var api = { enhance: enhance, observe: observe, progress: progress };
  if (typeof window !== 'undefined') window.ArtificerReading = api;
  else if (typeof globalThis !== 'undefined') globalThis.ArtificerReading = api;
})();
