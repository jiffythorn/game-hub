/* Game Hub shared game layer: guarded saved data and tab-loss pause, plus
   focus handling for pop-up overlays. Loaded by the game pages that use it and
   inlined into the standalone ZIPs by scripts/build_downloads.py. */
(function () {
  'use strict';

  var GH = (window.GH = window.GH || {});

  /* Corrupt or out-of-date saves fall back instead of throwing on load. */
  GH.readJSON = function (key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      var value = JSON.parse(raw);
      return value === null || value === undefined ? fallback : value;
    } catch (err) {
      return fallback;
    }
  };

  GH.readNumber = function (key, fallback) {
    try {
      var value = Number(localStorage.getItem(key));
      return Number.isFinite(value) ? value : fallback;
    } catch (err) {
      return fallback;
    }
  };

  /* The page passes its own pause; a game that is not running ignores it. */
  GH.onHidden = function (pause) {
    if (typeof pause !== 'function') return;
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) return;
      try {
        pause();
      } catch (err) {
        /* nothing to pause */
      }
    });
  };

  /* Overlays take focus when they open, give it back when they close, and
     Escape resumes a paused game. */
  (function overlayFocus() {
    var ACTIONS =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    var open = new WeakSet();
    var lastFocus = null;

    function visibleActions(panel) {
      return Array.prototype.filter.call(panel.querySelectorAll(ACTIONS), function (el) {
        var rect = el.getBoundingClientRect();
        return rect.width > 1 && rect.height > 1;
      });
    }

    function isOpen(panel) {
      if (!panel.classList.contains('show') && !panel.classList.contains('visible')) return false;
      var rect = panel.getBoundingClientRect();
      return rect.width > 1 && rect.height > 1;
    }

    function focus(el) {
      try {
        el.focus({ preventScroll: true });
      } catch (err) {
        el.focus();
      }
    }

    function sync() {
      var panels = document.querySelectorAll('.overlay');
      for (var i = 0; i < panels.length; i++) {
        var panel = panels[i];
        var actions = visibleActions(panel);
        if (isOpen(panel) && actions.length) {
          if (!open.has(panel)) {
            open.add(panel);
            lastFocus = document.activeElement;
            focus(actions[0]);
          } else if (document.activeElement === document.body || document.activeElement === document.documentElement) {
            focus(actions[0]); // content landed after the panel opened
          }
        } else if (open.has(panel)) {
          open.delete(panel);
          if (lastFocus && document.contains(lastFocus)) focus(lastFocus);
          lastFocus = null;
        }
      }
    }

    document.addEventListener(
      'keydown',
      function (event) {
        if (event.key !== 'Escape') return;
        var panels = document.querySelectorAll('.overlay.show, .overlay.visible');
        for (var i = panels.length - 1; i >= 0; i--) {
          if (!/pause/i.test((panels[i].querySelector('h2') || {}).textContent || '')) continue;
          var actions = visibleActions(panels[i]);
          if (!actions.length) continue;
          event.preventDefault();
          actions[0].click();
          return;
        }
      },
      true
    );

    new MutationObserver(sync).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden'],
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync);
    else sync();
  })();
})();
