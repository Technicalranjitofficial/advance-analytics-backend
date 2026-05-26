/**
 * Advance Analytics Tracker — t.js
 * Embed: <script async src="https://your-analytics.com/t.js" data-site-id="YOUR_API_KEY"></script>
 * Size target: < 3KB gzipped
 */
(function (w, d) {
  'use strict';

  var script = d.currentScript || d.querySelector('script[data-site-id]');
  if (!script) return;

  var siteId = script.getAttribute('data-site-id');
  var endpoint = script.getAttribute('data-endpoint') ||
    (script.src.replace(/\/t\.js.*$/, '') + '/api/collect');

  if (!siteId) return;

  // ── UUID generator ─────────────────────────────────────────────
  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  // ── Visitor ID (persistent across sessions, unique per browser) ─
  var VISITOR_KEY = '_aa_vid';
  var vid = localStorage.getItem(VISITOR_KEY);
  if (!vid) {
    vid = uuid();
    localStorage.setItem(VISITOR_KEY, vid);
  }

  // ── Session ID (tab-scoped, resets on new tab) ──────────────────
  var SESSION_KEY = '_aa_sid';
  var sid = sessionStorage.getItem(SESSION_KEY);
  if (!sid) {
    sid = uuid();
    sessionStorage.setItem(SESSION_KEY, sid);
  }

  // ── Build base payload ──────────────────────────────────────────
  function payload(event, extra) {
    var sp = new URLSearchParams(w.location.search);
    var base = {
      site_id: siteId,
      visitor_id: vid,
      session_id: sid,
      event: event,
      url: w.location.href,
      path: w.location.pathname,
      referrer: d.referrer || '',
      screen_w: w.screen.width,
      screen_h: w.screen.height,
      utm_source: sp.get('utm_source') || '',
      utm_medium: sp.get('utm_medium') || '',
      utm_campaign: sp.get('utm_campaign') || '',
      timestamp: Date.now(),
    };
    return Object.assign(base, extra || {});
  }

  // ── Send via sendBeacon (non-blocking, survives page unload) ────
  function send(data) {
    var body = JSON.stringify(data);
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(endpoint, new Blob([body], { type: 'application/json' }));
      } else {
        fetch(endpoint, {
          method: 'POST',
          body: body,
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
        });
      }
    } catch (e) { /* silent fail — never break the host page */ }
  }

  // ── Page view ────────────────────────────────────────────────────
  function trackPageview() {
    send(payload('pageview'));
  }

  // Initial pageview
  trackPageview();

  // ── SPA navigation (Next.js / React Router / Vue Router) ────────
  var lastPath = w.location.pathname;

  function onNav() {
    // Defer to allow the URL to update first
    setTimeout(function () {
      if (w.location.pathname !== lastPath) {
        lastPath = w.location.pathname;
        trackPageview();
      }
    }, 50);
  }

  // Monkey-patch history API
  var origPush    = history.pushState;
  var origReplace = history.replaceState;
  history.pushState = function () { origPush.apply(history, arguments); onNav(); };
  history.replaceState = function () { origReplace.apply(history, arguments); onNav(); };
  w.addEventListener('popstate', onNav);

  // ── Web Vitals ───────────────────────────────────────────────────
  function sendVital(name, value) {
    send(payload('web_vital', { props: { name: name, value: String(Math.round(value * 100) / 100) } }));
  }

  try {
    if ('PerformanceObserver' in w) {
      // LCP
      new PerformanceObserver(function (list) {
        var entries = list.getEntries();
        if (entries.length) sendVital('LCP', entries[entries.length - 1].startTime);
      }).observe({ type: 'largest-contentful-paint', buffered: true });

      // CLS
      var clsValue = 0;
      new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (e) {
          if (!e.hadRecentInput) clsValue += e.value;
        });
        sendVital('CLS', clsValue);
      }).observe({ type: 'layout-shift', buffered: true });

      // FID
      new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (e) {
          sendVital('FID', e.processingStart - e.startTime);
        });
      }).observe({ type: 'first-input', buffered: true });
    }

    // TTFB from Navigation Timing
    var nav = performance.getEntriesByType('navigation')[0];
    if (nav) sendVital('TTFB', nav.responseStart);
  } catch (e) { /* Web Vitals optional */ }

  // ── Public API: window.analytics.track(event, props) ───────────
  w.analytics = {
    track: function (event, props) {
      send(payload(event, { props: props || {} }));
    },
  };

})(window, document);
