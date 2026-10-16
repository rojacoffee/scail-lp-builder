/* Scail LP Builder runtime for published pages. No dependencies, ~3 KB gzipped.
 * - Fires Meta / TikTok / GA4 events per element (data-lpb payload, PRD §4.4)
 * - Forwards utm_* / fbclid / ttclid / gclid to outbound links
 * - Lead forms (fetch submit + Lead event after the server accepts)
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

  // Visitor id (first-party, random) and first-touch attribution kept for forms.
  function store(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (e) {}
    return v;
  }
  var vid = store("lpb_vid") || store("lpb_vid", "v." + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  var attribution = {};
  forwarded.forEach(function (kv) {
    attribution[kv[0]] = kv[1];
  });
  if (document.referrer) attribution.referrer = document.referrer.slice(0, 500);
  attribution.landing = location.href.slice(0, 500);

  // Lead forms: submit with fetch, fire the pixel event only after the server accepts.
  document.querySelectorAll("form[data-lpb-form]").forEach(function (form) {
    var msg = form.querySelector(".lpb-form-msg");
    var btn = form.querySelector("button[type=submit]");
    function show(text, ok) {
      if (!msg) return;
      msg.textContent = text;
      msg.className = "lpb-form-msg " + (ok ? "is-ok" : "is-err");
      msg.hidden = false;
    }
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!form.reportValidity()) return;
      var fd = new FormData(form);
      var fields = {};
      fd.forEach(function (v, k) {
        if (k.charAt(0) !== "_" && k !== "website" && typeof v === "string") fields[k] = v;
      });
      var id = eventId();
      if (btn) btn.disabled = true;
      fetch(form.getAttribute("action") || "/lpb-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          _page: fd.get("_page"),
          _block: fd.get("_block"),
          website: fd.get("website") || "",
          _vid: vid,
          _eid: id,
          fields: fields,
          attribution: attribution,
        }),
      })
        .then(function (r) {
          return r.json().then(function (j) {
            return { ok: r.ok, body: j };
          });
        })
        .then(function (res) {
          if (btn) btn.disabled = false;
          if (!res.ok || !res.body.ok) return show((res.body && res.body.error) || "Gagal mengirim. Coba lagi.", false);
          var event = form.getAttribute("data-lpb-form");
          if (event) {
            try {
              if (window.fbq) window.fbq("track", event, {}, { eventID: id });
            } catch (e) {}
            try {
              if (window.ttq) window.ttq.track(event === "Lead" ? "SubmitForm" : event, {}, { event_id: id });
            } catch (e) {}
          }
          try {
            if (window.gtag) window.gtag("event", "generate_lead", {});
          } catch (e) {}
          if (res.body.redirect) {
            setTimeout(function () {
              location.href = res.body.redirect;
            }, 300);
            return;
          }
          form.reset();
          show(res.body.message, true);
        })
        .catch(function () {
          if (btn) btn.disabled = false;
          show("Koneksi bermasalah. Coba lagi.", false);
        });
    });
  });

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
