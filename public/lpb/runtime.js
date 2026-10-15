/* Scail LP Builder runtime for published pages. No dependencies, ~2 KB.
 * - Fires Meta / TikTok / GA4 events per element (data-lpb payload, PRD §4.4)
 * - Forwards utm_* / fbclid / ttclid / gclid to outbound links
 * - Countdown timers and sticky CTA visibility
 */
(function () {
  "use strict";
  var FORWARD = /^(utm_[a-z]+|fbclid|ttclid|gclid)$/;
  var params = new URLSearchParams(location.search);
  var forwarded = [];
  params.forEach(function (v, k) {
    if (FORWARD.test(k)) forwarded.push([k, v]);
  });

  function payload(el) {
    try {
      return JSON.parse(el.getAttribute("data-lpb") || "{}");
    } catch (e) {
      return {};
    }
  }

  function eventId() {
    return "lpb." + Date.now().toString(36) + "." + Math.random().toString(36).slice(2, 10);
  }

  // Forward ad-click parameters onto marked outbound links.
  if (forwarded.length) {
    document.querySelectorAll("a[data-lpb]").forEach(function (a) {
      var p = payload(a);
      if (!p.u || !a.href || !/^https?:/.test(a.href)) return;
      try {
        var url = new URL(a.href);
        forwarded.forEach(function (kv) {
          if (!url.searchParams.has(kv[0])) url.searchParams.set(kv[0], kv[1]);
        });
        a.href = url.toString();
      } catch (e) {}
    });
  }

  function fire(p) {
    var id = eventId();
    var data = {};
    if (typeof p.v === "number") {
      data.value = p.v;
      data.currency = "IDR";
    }
    if (p.n) data.content_name = p.n;
    try {
      if (p.m && window.fbq) {
        if (p.mc) window.fbq("trackCustom", p.m, data, { eventID: id });
        else window.fbq("track", p.m, data, { eventID: id });
      }
    } catch (e) {}
    try {
      if (p.t && window.ttq) window.ttq.track(p.t, data, { event_id: id });
    } catch (e) {}
    try {
      if (p.g && window.gtag) window.gtag("event", p.g, { event_label: p.l || "", value: data.value, currency: data.currency });
    } catch (e) {}
    return id;
  }

  document.addEventListener(
    "click",
    function (ev) {
      var el = ev.target && ev.target.closest ? ev.target.closest("[data-lpb]") : null;
      if (!el) return;
      var p = payload(el);
      fire(p);
      var href = el.getAttribute("href");
      // Give pixels a moment before leaving the page in the same tab.
      var leavesPage = href && href.charAt(0) !== "#" && el.getAttribute("target") !== "_blank";
      if (leavesPage && !ev.defaultPrevented && ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey) {
        ev.preventDefault();
        var go = function () {
          location.href = el.href;
        };
        setTimeout(go, 300);
      }
    },
    true
  );

  // Countdown timers (data-lpb-countdown = ISO end time).
  var timers = document.querySelectorAll("[data-lpb-countdown]");
  if (timers.length) {
    var tick = function () {
      timers.forEach(function (box) {
        var end = Date.parse(box.getAttribute("data-lpb-countdown") || "");
        if (isNaN(end)) return;
        var s = Math.max(0, Math.floor((end - Date.now()) / 1000));
        if (s === 0) {
          var wrap = box.querySelector(".lpb-cd");
          if (wrap) {
            var done = document.createElement("p");
            done.className = "lpb-cd-done";
            done.textContent = box.getAttribute("data-lpb-done") || "Promo sudah berakhir";
            wrap.replaceWith(done);
          }
          return;
        }
        var v = { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
        box.querySelectorAll("[data-lpb-cd-unit]").forEach(function (n) {
          n.textContent = String(v[n.getAttribute("data-lpb-cd-unit")]).padStart(2, "0");
        });
      });
    };
    tick();
    setInterval(tick, 1000);
  }

  // Sticky CTA: show after the visitor scrolls past N% of the page.
  var stickies = document.querySelectorAll("[data-lpb-sticky]");
  if (stickies.length) {
    var onScroll = function () {
      var max = document.documentElement.scrollHeight - innerHeight;
      var pct = max > 0 ? (scrollY / max) * 100 : 100;
      stickies.forEach(function (el) {
        var after = parseFloat(el.getAttribute("data-lpb-sticky") || "0");
        el.classList.toggle("is-visible", pct >= after);
      });
    };
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
})();
