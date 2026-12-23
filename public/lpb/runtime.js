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
  var FORWARD = /^(utm_[a-z]+|fbclid|ttclid|gclid|gbraid|wbraid)$/;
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
      tagWhatsapp(el);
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

  // Order WA (PRD-order-wa): a WhatsApp link gets a fresh 8-char code hidden in
  // the message as zero-width characters (after the first word and at the end),
  // and the click is recorded so the CS can tie the chat to this ad click.
  // Same scheme as src/lib/wa-code.ts; keep them in sync.
  var WA_ALPHA = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  var WA_RE = /^https:\/\/(wa\.me|api\.whatsapp\.com)\//;
  function waEncode(code) {
    var out = "\u2060";
    for (var i = 0; i < code.length; i++) {
      var v = WA_ALPHA.indexOf(code.charAt(i));
      for (var b = 4; b >= 0; b--) out += (v >> b) & 1 ? "\u200C" : "\u200B";
    }
    return out + "\u2060";
  }
  function waNewCode() {
    var bytes = new Uint8Array(8);
    try {
      crypto.getRandomValues(bytes);
    } catch (e) {
      for (var k = 0; k < 8; k++) bytes[k] = Math.floor(Math.random() * 256);
    }
    var s = "";
    for (var i = 0; i < 8; i++) s += WA_ALPHA.charAt(bytes[i] & 31);
    return s;
  }
  function tagWhatsapp(el) {
    if (document.body.getAttribute("data-lpb-ow") !== "1" || !PAGE) return;
    var href = el.getAttribute("href") || "";
    if (!WA_RE.test(href)) return;
    var q = href.indexOf("?");
    var base = q === -1 ? href : href.slice(0, q);
    var parts = q === -1 ? [] : href.slice(q + 1).split("&");
    var text = "";
    var rest = [];
    parts.forEach(function (kv) {
      if (kv.indexOf("text=") === 0) {
        try {
          text = decodeURIComponent(kv.slice(5).replace(/\+/g, " "));
        } catch (e) {
          text = "";
        }
      } else if (kv) rest.push(kv);
    });
    // A second click on the same button replaces the old code.
    text = text.replace(/[\u2060\u200B\u200C]/g, "");
    var code = waNewCode();
    var enc = waEncode(code);
    var sp = text.indexOf(" ");
    var tagged = (sp > 0 ? text.slice(0, sp) + enc + text.slice(sp) : text) + enc;
    // encodeURIComponent, not URLSearchParams: WhatsApp shows a "+" for "+"-encoded spaces.
    el.setAttribute("href", base + "?" + rest.concat("text=" + encodeURIComponent(tagged)).join("&"));
    var block = el.closest("[data-b]");
    var body = JSON.stringify({
      p: PAGE,
      b: block ? block.getAttribute("data-b") : "",
      code: code,
      eid: el.__lpbEid || "",
      vid: vid,
      fbp: cookie("_fbp") || undefined,
      fbc: fbc() || undefined,
      gk: gclk ? gclk.k : undefined,
      gv: gclk ? gclk.v : undefined,
      url: location.href.slice(0, 500),
      d: innerWidth < 768 ? "m" : innerWidth < 1024 ? "t" : "d",
      u: { s: params.get("utm_source") || "", m: params.get("utm_medium") || "", c: params.get("utm_campaign") || "", t: params.get("utm_content") || "", r: params.get("utm_term") || "" },
    });
    var sent = false;
    try {
      sent = navigator.sendBeacon && navigator.sendBeacon("/lpb-wa", body);
    } catch (e) {}
    if (!sent) {
      try {
        fetch("/lpb-wa", { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "text/plain" } });
      } catch (e) {}
    }
  }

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

  // Google Ads click id (gclid, or gbraid / wbraid on some iOS clicks), kept 90
  // days so a WhatsApp click on a later visit still links to the ad click.
  var gclk = (function () {
    var keys = ["gclid", "gbraid", "wbraid"];
    for (var i = 0; i < keys.length; i++) {
      var v = params.get(keys[i]);
      if (v && /^[A-Za-z0-9_-]{10,300}$/.test(v)) {
        var hit = { k: keys[i], v: v, t: Date.now() };
        store("lpb_gclk", JSON.stringify(hit));
        return hit;
      }
    }
    try {
      var kept = JSON.parse(store("lpb_gclk") || "null");
      if (kept && kept.v && Date.now() - kept.t < 90 * 864e5) return kept;
    } catch (e) {}
    return null;
  })();

  var vid = store("lpb_vid") || store("lpb_vid", "v." + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  var attribution = {};
  forwarded.forEach(function (kv) {
    attribution[kv[0]] = kv[1];
  });
  if (document.referrer) attribution.referrer = document.referrer.slice(0, 500);
  attribution.landing = location.href.slice(0, 500);

  // Lead forms: submit with fetch, fire the pixel event only after the server accepts.
  // Two-step forms (data-lpb-steps="2") show step 1, save it as a partial lead on
  // "Lanjut", then show step 2. Without JavaScript every field shows at once.
  var OPENED = Date.now();
  document.querySelectorAll("form[data-lpb-form]").forEach(function (form) {
    var msg = form.querySelector(".lpb-form-msg");
    var btn = form.querySelector("button[type=submit]");
    function show(text, ok) {
      if (!msg) return;
      msg.textContent = text;
      msg.className = "lpb-form-msg " + (ok ? "is-ok" : "is-err");
      msg.hidden = false;
    }
    function hide() {
      if (msg) msg.hidden = true;
    }
    function body(fd, extra) {
      var fields = {};
      fd.forEach(function (v, k) {
        if (k.charAt(0) !== "_" && k !== "website" && typeof v === "string") fields[k] = v;
      });
      var out = {
        _fbp: cookie("_fbp"),
        _fbc: fbc(),
        _url: location.href.slice(0, 500),
        _page: fd.get("_page"),
        _block: fd.get("_block"),
        _ft: String(Date.now() - OPENED),
        website: fd.get("website") || "",
        _vid: vid,
        fields: fields,
        attribution: attribution,
      };
      for (var k in extra) out[k] = extra[k];
      return JSON.stringify(out);
    }
    function post(json) {
      return fetch(form.getAttribute("action") || "/lpb-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: json }).then(function (r) {
        return r.json().then(function (j) {
          return { ok: r.ok, body: j };
        });
      });
    }

    // ---- two steps
    var steps = form.getAttribute("data-lpb-steps") === "2";
    var step = 1;
    var partial = null; // promise of the partial-lead token
    var one = steps ? form.querySelectorAll('[data-lpb-step="1"]') : [];
    var two = steps ? form.querySelectorAll('[data-lpb-step="2"]') : [];
    var counter, next, back;
    function setStep(n) {
      step = n;
      one.forEach(function (el) {
        if (n === 1) el.removeAttribute("data-lpb-hide");
        else el.setAttribute("data-lpb-hide", "");
      });
      two.forEach(function (el) {
        if (n === 2) el.removeAttribute("data-lpb-hide");
        else el.setAttribute("data-lpb-hide", "");
      });
      if (btn) {
        if (n === 2) btn.removeAttribute("data-lpb-hide");
        else btn.setAttribute("data-lpb-hide", "");
      }
      if (next) {
        if (n === 1) next.removeAttribute("data-lpb-hide");
        else next.setAttribute("data-lpb-hide", "");
      }
      if (back) {
        if (n === 2) back.removeAttribute("data-lpb-hide");
        else back.setAttribute("data-lpb-hide", "");
      }
      if (counter) counter.textContent = "Langkah " + n + " dari 2";
    }
    function stepValid(list) {
      for (var i = 0; i < list.length; i++) {
        var input = list[i].querySelector("input,select,textarea");
        if (input && !input.reportValidity()) return false;
      }
      return true;
    }
    if (steps && two.length && btn) {
      counter = document.createElement("p");
      counter.className = "lpb-form-steps";
      form.insertBefore(counter, form.firstChild);
      next = document.createElement("button");
      next.type = "button";
      next.textContent = form.getAttribute("data-lpb-next") || "Lanjut";
      next.setAttribute("style", btn.getAttribute("style") || "");
      next.className = "lpb-form-next";
      btn.parentNode.insertBefore(next, btn);
      back = document.createElement("button");
      back.type = "button";
      back.className = "lpb-form-back";
      back.textContent = "Kembali";
      btn.parentNode.insertBefore(back, btn.nextSibling);
      next.addEventListener("click", function () {
        hide();
        if (!stepValid(one)) return;
        var fd = new FormData(form);
        // Only step-1 values go out now; the server keeps them as a partial lead.
        two.forEach(function (el) {
          var input = el.querySelector("input,select,textarea");
          if (input && input.name) fd.delete(input.name);
        });
        // Going back and forth updates the same partial lead instead of adding another.
        partial = Promise.resolve(partial)
          .then(function (token) {
            return post(body(fd, { _stage: "partial", _partial: token || "" }));
          })
          .then(function (res) {
            if (!res.ok || !res.body.ok) {
              show((res.body && res.body.error) || "Gagal mengirim. Coba lagi.", false);
              setStep(1);
              return null;
            }
            return res.body.partial || null;
          })
          .catch(function () {
            return null;
          });
        setStep(2);
        var first = two[0] && two[0].querySelector("input,select,textarea");
        if (first) first.focus();
      });
      back.addEventListener("click", function () {
        hide();
        setStep(1);
      });
      setStep(1);
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (steps && step === 1 && next) {
        next.click();
        return;
      }
      if (!form.reportValidity()) return;
      var fd = new FormData(form);
      var id = eventId();
      if (btn) btn.disabled = true;
      hide();
      Promise.resolve(partial)
        .then(function (token) {
          return post(body(fd, { _eid: id, _partial: token || "" }));
        })
        .then(function (res) {
          if (btn) btn.disabled = false;
          if (!res.ok || !res.body.ok) return show((res.body && res.body.error) || "Gagal mengirim. Coba lagi.", false);
          var event = form.getAttribute("data-lpb-form");
          // Leads the server held back (duplicate, too fast…) do not fire the pixel.
          var counts = res.body.track !== false;
          if (event && counts) {
            try {
              if (window.fbq) window.fbq("track", event, {}, { eventID: id });
            } catch (e) {}
            try {
              if (window.ttq) window.ttq.track(event === "Lead" ? "SubmitForm" : event, {}, { event_id: id });
            } catch (e) {}
          }
          if (counts) {
            try {
              if (window.gtag) window.gtag("event", "generate_lead", {});
            } catch (e) {}
            var blockEl = form.closest("[data-b]");
            track({ t: "lead", b: blockEl ? blockEl.getAttribute("data-b") : "" });
            flush();
          }
          partial = null;
          if (res.body.redirect) {
            setTimeout(function () {
              location.href = res.body.redirect;
            }, 300);
            return;
          }
          form.reset();
          if (steps && next) setStep(1);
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

    // Web Vitals from this real visit (LCP, INP, CLS, FCP, TTFB), sent once when
    // the visitor leaves or hides the page. Same definitions as Google's.
    (function () {
      if (!("PerformanceObserver" in window)) return;
      var v = {};
      var sent = false;
      function observe(type, cb, opts) {
        try {
          var po = new PerformanceObserver(function (list) {
            list.getEntries().forEach(cb);
          });
          var o = { type: type, buffered: true };
          for (var k in opts || {}) o[k] = opts[k];
          po.observe(o);
        } catch (e) {}
      }
      observe("largest-contentful-paint", function (e) {
        v.LCP = e.startTime;
      });
      observe("paint", function (e) {
        if (e.name === "first-contentful-paint") v.FCP = e.startTime;
      });
      var cls = 0;
      var win = 0;
      var winStart = 0;
      var winLast = 0;
      observe("layout-shift", function (e) {
        if (e.hadRecentInput) return;
        if (win && e.startTime - winLast < 1000 && e.startTime - winStart < 5000) win += e.value;
        else {
          win = e.value;
          winStart = e.startTime;
        }
        winLast = e.startTime;
        if (win > cls) cls = win;
        v.CLS = cls;
      });
      observe(
        "event",
        function (e) {
          if (e.interactionId && (!v.INP || e.duration > v.INP)) v.INP = e.duration;
        },
        { durationThreshold: 40 }
      );
      try {
        var nav = performance.getEntriesByType("navigation")[0];
        if (nav && nav.responseStart > 0) v.TTFB = nav.responseStart;
      } catch (e) {}
      function send() {
        if (sent) return;
        sent = true;
        ["LCP", "INP", "CLS", "FCP", "TTFB"].forEach(function (k) {
          if (typeof v[k] !== "number" || !(v[k] >= 0)) return;
          var val = k === "CLS" ? Math.round(v[k] * 1000) : Math.round(v[k]);
          track({ t: "vital", l: k, v: Math.min(100000, val) });
        });
        flush();
      }
      addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") send();
      });
      addEventListener("pagehide", send);
    })();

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

  // "Baru beli" notifications: real buyers from /lpb-sp, shown one by one with
  // their real order time. Nothing shows when there is no data.
  document.querySelectorAll("[data-lpb-sp]").forEach(function (host) {
    var cfg;
    try {
      cfg = JSON.parse(host.getAttribute("data-lpb-sp") || "{}");
    } catch (e) {
      return;
    }
    var mobile = innerWidth < 768;
    if ((cfg.on === "mobile" && !mobile) || (cfg.on === "desktop" && mobile)) return;
    try {
      if (sessionStorage.getItem("lpb_sp_off_" + cfg.b)) return;
    } catch (e) {}
    var SOURCE = { shopee: "Shopee", tiktok: "TikTok Shop", tokopedia: "Tokopedia", whatsapp: "WhatsApp", offline: "toko offline", lp: "", other: "" };
    function ago(t) {
      var m = Math.floor((Date.now() - t) / 60000);
      if (m < 10) return "baru saja";
      if (m < 60) return m + " menit lalu";
      var h = Math.floor(m / 60);
      if (h < 24) return h + " jam lalu";
      var d = Math.floor(h / 24);
      return d === 1 ? "kemarin" : d + " hari lalu";
    }
    function el(tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text) n.textContent = text;
      return n;
    }
    fetch("/lpb-sp?p=" + encodeURIComponent(cfg.p) + "&b=" + encodeURIComponent(cfg.b))
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        if (!data || !data.items) return;
        var queue = [];
        if (cfg.sum && data.week >= 5) queue.push({ summary: cfg.sum.replace("{jumlah}", String(data.week)) });
        data.items.forEach(function (it) {
          queue.push(it);
        });
        if (!queue.length) return;
        host.hidden = false;
        host.className = "lpb-sp lpb-sp-" + (cfg.pos === "top" ? "top" : "bottom");
        if (cfg.pos !== "top" && document.querySelector(".lpb-sticky")) host.style.setProperty("--lpb-sp-lift", "76px");
        var wrap = el("div", "lpb-sp-wrap");
        host.appendChild(wrap);
        var shown = 0;
        var stopped = false;
        function showNext() {
          if (stopped || shown >= cfg.max || !queue.length) return;
          var it = queue[shown % queue.length];
          shown++;
          var toast = el("div", "lpb-sp-toast");
          toast.setAttribute("role", "status");
          toast.setAttribute("style", host.getAttribute("style") || "");
          toast.style.removeProperty("--lpb-sp-lift");
          var txt = el("span", "lpb-sp-txt");
          if (it.summary) {
            toast.appendChild(el("span", "lpb-sp-ava", "\u2713"));
            txt.appendChild(el("b", "", it.summary));
          } else {
            toast.appendChild(el("span", "lpb-sp-ava", (it.n || "?").charAt(0).toUpperCase()));
            txt.appendChild(el("b", "", it.n));
            if (it.c) txt.appendChild(document.createTextNode(" dari " + it.c));
            txt.appendChild(document.createTextNode(" " + (it.k === "lead" ? cfg.lv : cfg.bv) + (it.pr ? " " : "")));
            if (it.pr) txt.appendChild(el("b", "", it.pr));
            var via = cfg.src && SOURCE[it.s] ? " \u00b7 via " + SOURCE[it.s] : "";
            txt.appendChild(el("small", "", ago(it.t) + via));
          }
          toast.appendChild(txt);
          var x = el("button", "lpb-sp-x", "\u00d7");
          x.type = "button";
          x.setAttribute("aria-label", "Tutup notifikasi");
          x.addEventListener("click", function () {
            stopped = true;
            toast.remove();
            try {
              sessionStorage.setItem("lpb_sp_off_" + cfg.b, "1");
            } catch (e) {}
          });
          toast.appendChild(x);
          wrap.innerHTML = "";
          wrap.appendChild(toast);
          requestAnimationFrame(function () {
            toast.classList.add("is-on");
          });
          setTimeout(function () {
            toast.classList.remove("is-on");
            setTimeout(function () {
              if (toast.parentNode) toast.remove();
            }, 400);
          }, cfg.dur * 1000);
          setTimeout(showNext, cfg.gap * 1000);
        }
        setTimeout(showNext, cfg.d0 * 1000);
      })
      .catch(function () {});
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
