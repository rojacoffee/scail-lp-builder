/* Scail LP Builder runtime for published pages. No dependencies, ~3 KB gzipped.
 * - Fires Meta / TikTok / GA4 events per element (data-lpb payload, PRD §4.4)
 * - Forwards utm_* / fbclid / ttclid / gclid to outbound links
 * - Lead forms (fetch submit + Lead event after the server accepts)
 * - First-party analytics: page views, clicks with in-block position (heatmap),
 *   CTA / rage / dead clicks, scroll depth, section views (PRD §4.9)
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
      // Remembered so the analytics event (and server-side CAPI) reuse the pixel's eventID.
      el.__lpbEid = fire(p);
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
  function cookie(name) {
    var m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    return m ? decodeURIComponent(m[1]) : "";
  }
  // Meta click id: the pixel's _fbc cookie, or built from fbclid as Meta documents.
  function fbc() {
    var c = cookie("_fbc");
    if (c) return c;
    var id = params.get("fbclid");
    return id ? "fb.1." + Date.now() + "." + id : "";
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
          _fbp: cookie("_fbp"),
          _fbc: fbc(),
          _url: location.href.slice(0, 500),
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
          var blockEl = form.closest("[data-b]");
          track({ t: "lead", b: blockEl ? blockEl.getAttribute("data-b") : "" });
          flush();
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

  // ---------------------------------------------------------------- analytics
  var PAGE = document.body.getAttribute("data-lpb-p");
  var VERSION = document.body.getAttribute("data-lpb-v");
  var ARM = document.body.getAttribute("data-lpb-x");
  var track = function () {};
  var flush = function () {};
  if (PAGE) {
    var sid = (function () {
      var now = Date.now();
      try {
        var raw = JSON.parse(sessionStorage.getItem("lpb_sid") || "null");
        // A session ends after 30 minutes without activity.
        var id = raw && now - raw.at < 30 * 60000 ? raw.id : "s." + now.toString(36) + Math.random().toString(36).slice(2, 8);
        sessionStorage.setItem("lpb_sid", JSON.stringify({ id: id, at: now }));
        return id;
      } catch (e) {
        return "s." + now.toString(36);
      }
    })();
    var w = innerWidth;
    var device = w < 768 ? "m" : w < 1024 ? "t" : "d";
    var refHost = "";
    try {
      refHost = document.referrer ? new URL(document.referrer).hostname : "";
    } catch (e) {}
    var utm = {
      s: params.get("utm_source") || "",
      m: params.get("utm_medium") || "",
      c: params.get("utm_campaign") || "",
      t: params.get("utm_content") || "",
    };
    var queue = [];
    flush = function () {
      if (!queue.length) return;
      var now = Date.now();
      var batch = queue.splice(0, 50).map(function (e) {
        var out = { t: e.t };
        if (e.b) out.b = e.b;
        if (e.l) out.l = String(e.l).slice(0, 120);
        if (typeof e.v === "number") out.v = e.v;
        if (typeof e.x === "number") out.x = e.x;
        if (typeof e.y === "number") out.y = e.y;
        if (e.i) out.i = e.i;
        if (e.m) out.m = e.m;
        if (e.mc) out.mc = true;
        if (typeof e.cv === "number") out.cv = e.cv;
        if (e.cn) out.cn = String(e.cn).slice(0, 120);
        out.o = Math.min(600000, now - e.at);
        return out;
      });
      var body = JSON.stringify({
        p: PAGE,
        v: VERSION || undefined,
        x: ARM || undefined,
        vid: vid,
        sid: sid,
        d: device,
        w: w,
        u: utm,
        r: refHost,
        fbp: cookie("_fbp") || undefined,
        fbc: fbc() || undefined,
        url: location.href.slice(0, 500),
        e: batch,
      });
      var sent = false;
      try {
        sent = navigator.sendBeacon && navigator.sendBeacon("/lpb-e", body);
      } catch (e) {}
      if (!sent) {
        try {
          fetch("/lpb-e", { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "text/plain" } });
        } catch (e) {}
      }
      if (queue.length) flush();
    };
    track = function (e) {
      e.at = Date.now();
      queue.push(e);
      if (queue.length >= 40) flush();
    };
    setInterval(flush, 5000);
    addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") flush();
    });
    addEventListener("pagehide", flush);

    // Send the page view at once: short bounces would otherwise never reach the server.
    track({ t: "pv" });
    flush();

    // Clicks: position inside the nearest block (0..1), for heatmaps.
    var recent = [];
    var INTERACTIVE = "a,button,input,select,textarea,label,summary,video,iframe,[data-lpb],[role=button]";
    document.addEventListener(
      "click",
      function (ev) {
        var target = ev.target;
        if (!target || !target.closest) return;
        var block = target.closest("[data-b]");
        var ev2 = { t: "click" };
        if (block) {
          var r = block.getBoundingClientRect();
          ev2.b = block.getAttribute("data-b");
          if (r.width > 0 && r.height > 0) {
            ev2.x = Math.max(0, Math.min(1, Math.round(((ev.clientX - r.left) / r.width) * 1000) / 1000));
            ev2.y = Math.max(0, Math.min(1, Math.round(((ev.clientY - r.top) / r.height) * 1000) / 1000));
          }
        }
        var cta = target.closest("[data-lpb]");
        if (cta) {
          var cp = payload(cta);
          ev2.t = "cta";
          ev2.l = cp.l || "";
          if (cp.m) {
            ev2.m = cp.m;
            if (cp.mc) ev2.mc = true;
            if (typeof cp.v === "number") ev2.cv = cp.v;
            if (cp.n) ev2.cn = cp.n;
            ev2.i = cta.__lpbEid || "";
          }
        } else if (!target.closest(INTERACTIVE)) {
          ev2.t = "dead";
        }
        track(ev2);
        // Rage click: 3 clicks within 800 ms and 32 px.
        var now = Date.now();
        recent = recent.filter(function (c) {
          return now - c.at < 800 && Math.abs(c.x - ev.clientX) < 32 && Math.abs(c.y - ev.clientY) < 32;
        });
        recent.push({ at: now, x: ev.clientX, y: ev.clientY });
        if (recent.length === 3) track({ t: "rage", b: ev2.b, x: ev2.x, y: ev2.y });
        if (cta) flush();
      },
      true
    );

    // Scroll depth milestones.
    var marks = [25, 50, 75, 100];
    var onDepth = function () {
      var max = document.documentElement.scrollHeight - innerHeight;
      var pct = max > 0 ? ((scrollY + 1) / max) * 100 : 100;
      while (marks.length && pct >= marks[0]) track({ t: "scroll", v: marks.shift() });
    };
    addEventListener("scroll", onDepth, { passive: true });
    setTimeout(onDepth, 1000);

    // Section views: at least half the block visible for one second, once per block.
    if ("IntersectionObserver" in window) {
      var timers = {};
      var seen = {};
      var io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (en) {
            var id = en.target.getAttribute("data-b");
            if (!id || seen[id]) return;
            if (en.isIntersecting) {
              timers[id] = setTimeout(function () {
                seen[id] = true;
                track({ t: "view", b: id });
                io.unobserve(en.target);
              }, 1000);
            } else {
              clearTimeout(timers[id]);
            }
          });
        },
        { threshold: 0.5 }
      );
      document.querySelectorAll("[data-b]").forEach(function (el) {
        io.observe(el);
      });
    }
  }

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

  // Galleries: dots follow the swipe, a dot jumps to its image, and slideshows
  // advance on their own (data-lpb-gal = ms) until the visitor touches them.
  document.querySelectorAll(".lpb-gal").forEach(function (gal) {
    var track = gal.querySelector(".lpb-gal-track");
    var items = track ? track.querySelectorAll(".lpb-gal-item") : [];
    if (!track || items.length < 2) return;
    var dots = gal.querySelectorAll(".lpb-gal-dots span");
    var every = parseInt(gal.getAttribute("data-lpb-gal") || "0", 10);
    var current = 0;
    var resumeAt = 0;
    // Any touch pauses the slideshow for two intervals.
    var hold = function () {
      resumeAt = Date.now() + every * 2;
    };
    var offset = function (i) {
      return items[i].offsetLeft - items[0].offsetLeft;
    };
    var go = function (i) {
      track.scrollTo({ left: offset(i), behavior: "smooth" });
    };
    var sync = function () {
      var x = track.scrollLeft;
      var i = 0;
      if (x >= track.scrollWidth - track.clientWidth - 2) i = items.length - 1;
      else
        for (var k = 1; k < items.length; k++) if (Math.abs(offset(k) - x) < Math.abs(offset(i) - x)) i = k;
      current = i;
      dots.forEach(function (d, k) {
        d.classList.toggle("is-on", k === i);
      });
    };
    var queued = false;
    track.addEventListener(
      "scroll",
      function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () {
          queued = false;
          sync();
        });
      },
      { passive: true }
    );
    dots.forEach(function (d, k) {
      d.addEventListener("click", function () {
        hold();
        go(k);
      });
    });

    if (!(every > 0)) return;
    var visible = false;
    ["touchstart", "pointerdown", "wheel"].forEach(function (t) {
      track.addEventListener(t, hold, { passive: true });
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
      }, { threshold: 0.4 }).observe(gal);
    } else visible = true;
    setInterval(function () {
      if (!visible || document.hidden || Date.now() < resumeAt) return;
      go((current + 1) % items.length);
    }, every);
  });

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
