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

  /* The page passes its own pause; a game that is not running ignores it.
     The optional resume runs when the tab comes back, so a page that stops a
     clock can start it again from the same hook instead of adding a listener. */
  GH.onHidden = function (pause, resume) {
    if (typeof pause !== 'function') return;
    document.addEventListener('visibilitychange', function () {
      try {
        if (document.hidden) pause();
        else if (typeof resume === 'function') resume();
      } catch (err) {
        /* nothing to pause or resume */
      }
    });
  };

  /* Overlays take focus when they open and give it back when they close.
     Escape presses the topmost panel's own button, so a panel with no pause
     behind it — an intro, a win, a lost round — closes the same way. */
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

    /* The panel's own way out: its primary button when that is live (start,
       resume, play again), otherwise its first live button. A panel that is
       only waiting, with its primary disabled, is left alone. */
    function escapeAction(panel) {
      var primary = panel.querySelector('.btn-primary');
      var actions = visibleActions(panel);
      if (primary) return actions.indexOf(primary) >= 0 ? primary : null;
      return actions.length ? actions[0] : null;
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
          if (!isOpen(panels[i])) continue;
          var action = escapeAction(panels[i]);
          if (!action) continue;
          event.preventDefault();
          /* The page's own Escape shortcut must not run as well: Escape on a
             paused game resumes it once, not twice. */
          event.stopPropagation();
          action.click();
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
