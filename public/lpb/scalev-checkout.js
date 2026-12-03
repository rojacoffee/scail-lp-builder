/*
 * Order form for pages pushed to Scalev (HTML Mode). Everything commercial runs
 * through Scalev's page runtime (window.Scalev): catalog, location lookup,
 * shipping, payment methods, totals and order creation. Nothing is sent to the
 * LP builder. Docs: https://dev.scalev.com/docs/html-mode-runtime
 */
(function () {
  "use strict";
  var root = document.getElementById("lpb-order");
  if (!root) return;
  var cfg = {};
  try {
    cfg = JSON.parse((document.getElementById("lpb-order-config") || {}).textContent || "{}");
  } catch (e) {}

  var $ = function (sel) {
    return root.querySelector(sel);
  };
  var rupiah = function (n) {
    var v = Math.round(Number(n) || 0);
    return "Rp" + v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var debounce = function (fn, ms) {
    var t;
    return function () {
      var a = arguments;
      clearTimeout(t);
      t = setTimeout(function () {
        fn.apply(null, a);
      }, ms);
    };
  };

  var S; // window.Scalev
  var state = {
    items: [], // { key, type, uniqueId, name, price, qty, max }
    payment: "",
    payments: [],
    location: null, // { id, label }
    postal: "",
    shipping: null,
    shippingOptions: [],
    busy: false,
    blocked: false,
  };
  var seq = { ship: 0, sum: 0, loc: 0 };

  function setMsg(el, text, kind) {
    el.textContent = text || "";
    el.className = "sco-msg" + (kind ? " sco-msg-" + kind : "");
    el.hidden = !text;
  }

  function chosenItems() {
    return state.items
      .filter(function (i) {
        return i.qty > 0;
      })
      .map(function (i) {
        return i.type === "bundle"
          ? { type: "bundle", bundlePriceOptionUniqueId: i.uniqueId, quantity: i.qty }
          : { type: "product", variantUniqueId: i.uniqueId, quantity: i.qty };
      });
  }
  function destination() {
    return state.location ? { subdistrictId: state.location.id, postalCode: state.postal || undefined } : null;
  }

  /* ---------- shipping promo (e.g. free shipping on Java) ---------- */
  var promo = cfg.shipPromo && cfg.shipPromo.code ? cfg.shipPromo : null;
  var promoBroken = false;
  function inArea() {
    if (!promo) return false;
    var prov = (state.location && state.location.province) || "";
    if (!promo.provinces || !promo.provinces.length) return true;
    return promo.provinces.indexOf(prov) !== -1;
  }
  // COD only qualifies when the whole fee is covered; other methods get up to `max` off.
  function promoFor(o) {
    if (!promo || promoBroken || !o || !inArea()) return null;
    var cost = Number(o.cost) || 0;
    var max = Number(promo.max) || 0;
    if (cost <= 0) return null;
    if (state.payment === "cod" && promo.codFullOnly && cost > max) return null;
    var off = max > 0 ? Math.min(cost, max) : cost;
    return { off: off, pay: cost - off };
  }
  function activeCode() {
    return promoFor(state.shipping) ? promo.code : "";
  }
  function allowedCourier(o) {
    var list = cfg.couriers || [];
    if (!list.length) return true;
    var code = String(o.courierCode || "").toLowerCase();
    return list.indexOf(code) !== -1;
  }

  /* ---------- products ---------- */
  function buildItems(store) {
    var out = [];
    (store.products || []).forEach(function (p) {
      var vs = p.variants || [];
      vs.forEach(function (v) {
        var label = vs.length > 1 || (v.name && !/^default$/i.test(v.name)) ? (p.name ? p.name + " - " : "") + v.name : p.name || v.name;
        out.push({ key: "v" + v.id, type: "product", uniqueId: v.uniqueId, name: label, price: Number(v.price) || 0, qty: 0, max: typeof v.availableQty === "number" ? v.availableQty : null });
      });
    });
    (store.bundlePriceOptions || []).forEach(function (b) {
      out.push({ key: "b" + b.id, type: "bundle", uniqueId: b.uniqueId, name: b.name, price: Number(b.price) || 0, qty: 0, max: null });
    });
    if (out.length === 1) out[0].qty = 1;
    return out;
  }

  function priceHtml(i) {
    var was = Number((cfg.compare || {})[i.key]) || 0;
    if (!(was > i.price)) return rupiah(i.price);
    var pct = Math.round(((was - i.price) / was) * 100);
    return "<s>" + rupiah(was) + "</s><span>" + rupiah(i.price) + "</span>" + (pct >= 1 ? '<span class="sco-save">Hemat ' + pct + "%</span>" : "");
  }

  function renderItems() {
    var box = $("[data-sco-items]");
    box.innerHTML = state.items
      .map(function (i) {
        var out = i.max !== null && i.max <= 0;
        return (
          '<div class="sco-item' + (i.qty > 0 ? " sco-on" : "") + '" data-key="' + esc(i.key) + '">' +
          '<div class="sco-item-text"><div class="sco-item-name">' + esc(i.name) + "</div>" +
          '<div class="sco-item-price">' + (out ? "Stok habis" : priceHtml(i)) + "</div></div>" +
          '<div class="sco-qty">' +
          '<button type="button" data-d="-1" aria-label="Kurangi ' + esc(i.name) + '"' + (i.qty <= 0 ? " disabled" : "") + ">&minus;</button>" +
          '<span aria-live="polite">' + i.qty + "</span>" +
          '<button type="button" data-d="1" aria-label="Tambah ' + esc(i.name) + '"' + (out || (i.max !== null && i.qty >= i.max) ? " disabled" : "") + ">+</button>" +
          "</div></div>"
        );
      })
      .join("");
  }

  /* ---------- payment ---------- */
  function renderPayments() {
    var box = $("[data-sco-pay]");
    if (!state.payments.length) {
      box.innerHTML = '<p class="sco-note">Metode pembayaran belum diatur di toko.</p>';
      return;
    }
    box.innerHTML = state.payments
      .map(function (p, idx) {
        return (
          '<label class="sco-opt"><input type="radio" name="sco-pay" value="' + esc(p.value) + '"' + (p.value === state.payment ? " checked" : "") + ">" +
          (p.logoUrl ? '<img src="' + esc(p.logoUrl) + '" alt="" loading="lazy">' : "") +
          "<span>" + esc(p.display || p.value) + "</span></label>"
        );
      })
      .join("");
  }

  /* ---------- location ---------- */
  var searchLoc = debounce(function (q) {
    var list = $("[data-sco-loc-list]");
    if (q.length < 3) {
      list.hidden = true;
      return;
    }
    var my = ++seq.loc;
    list.hidden = false;
    list.innerHTML = '<li class="sco-note">Mencari…</li>';
    S.location
      .search({ search: q, pageSize: 20 })
      .then(function (rows) {
        if (my !== seq.loc) return;
        rows = rows || [];
        if (!rows.length) {
          list.innerHTML = '<li class="sco-note">Tidak ketemu. Coba ketik nama kecamatan atau kelurahan.</li>';
          return;
        }
        list.innerHTML = rows
          .map(function (r) {
            var label = [r.provinceName, r.cityName, r.name].filter(Boolean).join(", ");
            return '<li><button type="button" data-id="' + esc(r.id) + '" data-label="' + esc(label) + '" data-prov="' + esc(r.provinceName || "") + '">' + esc(label) + "</button></li>";
          })
          .join("");
      })
      .catch(function () {
        if (my === seq.loc) list.innerHTML = '<li class="sco-note">Gagal mencari lokasi. Coba lagi.</li>';
      });
  }, 350);

  function pickLocation(id, label, province) {
    state.location = { id: Number(id), label: label, province: province || "" };
    state.postal = "";
    var input = $("[data-sco-loc]");
    input.value = label;
    $("[data-sco-loc-list]").hidden = true;
    var sel = $("[data-sco-postal]");
    sel.innerHTML = '<option value="">Memuat kode pos…</option>';
    sel.disabled = true;
    S.location
      .postalCodes(state.location.id)
      .then(function (rows) {
        var codes = (rows || [])
          .map(function (r) {
            return r.postalCode;
          })
          .filter(Boolean);
        sel.innerHTML = (codes.length === 1 ? "" : '<option value="">Pilih kode pos</option>') + codes.map(function (c) {
          return '<option value="' + esc(c) + '">' + esc(c) + "</option>";
        }).join("");
        sel.disabled = !codes.length;
        if (codes.length === 1) state.postal = codes[0];
        if (!codes.length) sel.innerHTML = '<option value="">Tidak ada kode pos</option>';
        refreshShipping();
      })
      .catch(function () {
        sel.innerHTML = '<option value="">Gagal memuat kode pos</option>';
        refreshShipping();
      });
  }

  /* ---------- shipping ---------- */
  function shipPrice(o) {
    var pr = promoFor(o);
    if (!pr) return "<b>" + rupiah(o.cost) + "</b>";
    return '<span class="sco-shipp"><s>' + rupiah(o.cost) + "</s><b>" + (pr.pay > 0 ? rupiah(pr.pay) : "Gratis") + "</b></span>";
  }
  function promoNote() {
    var el = $("[data-sco-promo]");
    if (!el) return;
    if (!promo) return (el.hidden = true);
    el.hidden = false;
    el.textContent = promo.note || "";
  }

  function renderShipping(text) {
    var box = $("[data-sco-ship]");
    if (text) {
      box.innerHTML = '<p class="sco-note">' + esc(text) + "</p>";
      return;
    }
    box.innerHTML = state.shippingOptions
      .map(function (o, idx) {
        var on = state.shipping === o;
        return (
          '<label class="sco-opt"><input type="radio" name="sco-ship" value="' + idx + '"' + (on ? " checked" : "") + ">" +
          (o.logoUrl ? '<img src="' + esc(o.logoUrl) + '" alt="" loading="lazy">' : "") +
          "<span>" + esc((o.courierCode ? o.courierCode.toUpperCase() + " " : "") + (o.name || "")) +
          (o.etd ? ' <small>(' + esc(o.etd) + " hari)</small>" : "") + "</span>" + shipPrice(o) + "</label>"
        );
      })
      .join("");
  }

  var refreshShipping = debounce(function () {
    var items = chosenItems();
    var dest = destination();
    state.shipping = null;
    state.shippingOptions = [];
    if (!items.length) return renderShipping("Pilih produk dulu."), refreshSummary();
    if (!dest) return renderShipping("Isi kecamatan/kelurahan dulu, ongkir muncul di sini."), refreshSummary();
    if (!state.payment) return renderShipping("Pilih metode pembayaran dulu."), refreshSummary();
    var my = ++seq.ship;
    renderShipping("Menghitung ongkir…");
    S.checkout
      .shippingOptions({ items: items, destination: dest, paymentMethod: state.payment })
      .then(function (opts) {
        if (my !== seq.ship) return;
        state.shippingOptions = (opts || []).filter(allowedCourier).sort(function (a, b) {
          return (Number(a.cost) || 0) - (Number(b.cost) || 0);
        });
        state.shipping = state.shippingOptions[0] || null;
        if (!state.shippingOptions.length) renderShipping((cfg.couriers || []).length ? "JNE belum tersedia untuk alamat dan pembayaran ini." : "Belum ada kurir untuk alamat dan pembayaran ini.");
        else renderShipping();
        refreshSummary();
      })
      .catch(function (e) {
        if (my !== seq.ship) return;
        renderShipping((e && e.message) || "Gagal menghitung ongkir.");
        refreshSummary();
      });
  }, 250);

  /* ---------- summary ---------- */
  function subtotal() {
    return state.items.reduce(function (s, i) {
      return s + i.price * i.qty;
    }, 0);
  }
  function renderSummary(rows, total, note) {
    var box = $("[data-sco-sum]");
    box.innerHTML =
      rows
        .map(function (r) {
          return '<div class="sco-row"><span>' + esc(r[0]) + "</span><span>" + esc(r[1]) + "</span></div>";
        })
        .join("") +
      (total != null ? '<div class="sco-row sco-total"><span>Total</span><span>' + rupiah(total) + "</span></div>" : "") +
      (note ? '<p class="sco-note">' + esc(note) + "</p>" : "");
  }
  var refreshSummary = debounce(function () {
    var items = chosenItems();
    if (!items.length) return renderSummary([], null, "Belum ada produk dipilih.");
    var base = [["Subtotal produk", rupiah(subtotal())]];
    if (!state.shipping) return renderSummary(base, null, "Total muncul setelah ongkir dipilih.");
    var my = ++seq.sum;
    renderSummary(base, null, "Menghitung total…");
    S.checkout
      .estimateSummary(withCode({ items: items, destination: destination(), paymentMethod: state.payment, shipping: state.shipping, includeBreakdown: true }))
      .then(function (s) {
        if (my !== seq.sum) return;
        var rows = [["Subtotal produk", rupiah(s.productPrice)]];
        if (Number(s.productDiscount)) rows.push(["Diskon", "-" + rupiah(s.productDiscount)]);
        rows.push(["Ongkir", rupiah(s.shippingCost)]);
        var shipOff = Number(s.shippingDiscount) || Number(s.discountCodeDiscount) || 0;
        if (shipOff) rows.push([(promo && promo.label) || "Potongan ongkir", "-" + rupiah(shipOff)]);
        if (Number(s.otherIncome)) rows.push([s.otherIncomeName || "Biaya lain", rupiah(s.otherIncome)]);
        if (Number(s.serviceFee)) rows.push(["Biaya layanan", rupiah(s.serviceFee)]);
        renderSummary(rows, s.grossRevenue);
      })
      .catch(function () {
        if (my !== seq.sum) return;
        // A rejected promo code must never block checkout: drop it and price normally.
        if (activeCode() && !promoBroken) {
          promoBroken = true;
          renderShipping();
          return refreshSummary();
        }
        renderSummary(base.concat([["Ongkir", rupiah(state.shipping.cost)]]), subtotal() + (Number(state.shipping.cost) || 0), "Total akhir dihitung ulang saat pesanan dibuat.");
      });
  }, 200);

  /* ---------- intent (Scalev abandoned-checkout follow up) ---------- */
  var form = $("form");
  var pushIntent = debounce(function () {
    if (!S.checkout || typeof S.checkout.updateIntent !== "function") return;
    try {
      S.checkout.updateIntent(payload(false));
    } catch (e) {}
  }, 800);

  function withCode(p) {
    var c = activeCode();
    if (c) p.discountCode = c;
    return p;
  }

  function payload(withShipping) {
    var f = form.elements;
    var p = {
      customer: { name: f["sco-name"].value.trim(), phone: f["sco-phone"].value.trim() },
      destination: Object.assign({ address: f["sco-address"].value.trim() }, destination() || {}),
      items: chosenItems(),
      paymentMethod: state.payment || undefined,
    };
    var email = f["sco-email"] ? f["sco-email"].value.trim() : "";
    if (email) p.customer.email = email;
    if (withShipping) {
      p.shipping = state.shipping;
      withCode(p);
    }
    return p;
  }

  /* ---------- submit ---------- */
  function validate() {
    var f = form.elements;
    if (!chosenItems().length) return "Pilih minimal 1 produk.";
    if (f["sco-name"].value.trim().length < 2) return (f["sco-name"].focus(), "Isi nama penerima.");
    if (!/^(\+?62|0)8\d{7,12}$/.test(f["sco-phone"].value.replace(/[\s-]/g, ""))) return (f["sco-phone"].focus(), "Nomor WhatsApp tidak valid. Contoh: 0812xxxxxxx");
    var em = f["sco-email"] ? f["sco-email"].value.trim() : "";
    if (cfg.emailRequired && !em) return (f["sco-email"].focus(), "Isi email.");
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return (f["sco-email"].focus(), "Email tidak valid.");
    if (!state.location) return ($("[data-sco-loc]").focus(), "Pilih kecamatan/kelurahan dari daftar.");
    if (f["sco-address"].value.trim().length < 8) return (f["sco-address"].focus(), "Isi alamat lengkap (jalan, nomor rumah, RT/RW).");
    if (!state.payment) return "Pilih metode pembayaran.";
    if (!state.shipping) return "Pilih kurir pengiriman.";
    return "";
  }

  function onSubmit(e) {
    e.preventDefault();
    var msg = $("[data-sco-msg]");
    if (state.busy || state.blocked) return;
    var err = validate();
    if (err) return setMsg(msg, err, "err");
    setMsg(msg, "");
    var btn = $("[data-sco-submit]");
    state.busy = true;
    btn.disabled = true;
    btn.textContent = "Memproses pesanan…";
    var p = payload(true);
    p.customer.phone = p.customer.phone.replace(/[\s-]/g, "");
    S.checkout
      .createOrder(p)
      .then(function (order) {
        try {
          S.prefill && S.prefill.save && S.prefill.save({ customer: p.customer, destination: p.destination }, { source: "checkout_form" });
        } catch (x) {}
        state.blocked = true;
        var target = order && typeof order.redirectUrl === "string" ? order.redirectUrl.trim() : "";
        if (target) {
          btn.textContent = "Pesanan dibuat, membuka halaman berikutnya…";
          // Navigate this frame only: the URL holds the order's secret slug, so it is never posted to a parent window.
          window.location.assign(target);
        } else {
          btn.textContent = "Pesanan dibuat";
          setMsg(msg, "Pesanan berhasil dibuat" + (order && order.orderId ? " (" + order.orderId + ")" : "") + ". Kami segera menghubungi kamu lewat WhatsApp.", "ok");
          if (order && order.publicOrderUrl) {
            var a = document.createElement("a");
            a.href = order.publicOrderUrl;
            a.textContent = "Lihat pesanan";
            a.className = "sco-link";
            msg.appendChild(document.createTextNode(" "));
            msg.appendChild(a);
          }
        }
      })
      .catch(function (error) {
        state.busy = false;
        if (error && error.orderOutcome === "unknown") {
          state.blocked = true;
          btn.textContent = "Status pesanan belum pasti";
          setMsg(msg, "Koneksi terputus saat membuat pesanan, jadi pesanan mungkin sudah masuk. Jangan pesan ulang dulu; hubungi admin untuk cek.", "err");
          return;
        }
        btn.disabled = false;
        btn.textContent = cfg.buttonText || "Pesan Sekarang";
        setMsg(msg, (error && error.message) || "Pesanan gagal dibuat. Coba lagi.", "err");
      });
  }

  /* ---------- wiring ---------- */
  function start() {
    S = window.Scalev;
    var data = S && S.data && S.data.get ? S.data.get() : null;
    var store = data && data.store;
    if (!store || !S.checkout) {
      root.querySelector("[data-sco-body]").innerHTML = '<p class="sco-note">Form order aktif setelah halaman dipublish di Scalev.</p>';
      return;
    }
    state.items = buildItems(store);
    state.payments = store.paymentMethodOptions || [];
    if (state.payments.length) state.payment = state.payments[0].value;
    renderItems();
    renderPayments();
    renderShipping("Isi kecamatan/kelurahan dulu, ongkir muncul di sini.");
    promoNote();
    renderSummary(state.items.some(function (i) { return i.qty > 0; }) ? [["Subtotal produk", rupiah(subtotal())]] : [], null, null);
    refreshSummary();

    root.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button") : null;
      if (!b || !root.contains(b)) return;
      if (b.hasAttribute("data-d")) {
        var key = b.closest("[data-key]").getAttribute("data-key");
        state.items.forEach(function (i) {
          if (i.key !== key) return;
          i.qty = Math.max(0, i.qty + Number(b.getAttribute("data-d")));
          if (i.max !== null) i.qty = Math.min(i.qty, i.max);
        });
        renderItems();
        var again = root.querySelector('[data-key="' + key + '"] [data-d="' + b.getAttribute("data-d") + '"]');
        if (again && !again.disabled) again.focus();
        refreshShipping();
        pushIntent();
      } else if (b.hasAttribute("data-id")) {
        pickLocation(b.getAttribute("data-id"), b.getAttribute("data-label"), b.getAttribute("data-prov"));
        pushIntent();
      }
    });
    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.name === "sco-pay") {
        state.payment = t.value;
        refreshShipping();
      } else if (t.name === "sco-ship") {
        state.shipping = state.shippingOptions[Number(t.value)] || null;
        refreshSummary();
      } else if (t.matches("[data-sco-postal]")) {
        state.postal = t.value;
        refreshShipping();
      }
      pushIntent();
    });
    var loc = $("[data-sco-loc]");
    loc.addEventListener("input", function () {
      if (state.location) {
        state.location = null;
        state.postal = "";
        var sel = $("[data-sco-postal]");
        sel.innerHTML = '<option value="">Pilih kecamatan dulu</option>';
        sel.disabled = true;
        refreshShipping();
      }
      searchLoc(loc.value.trim());
    });
    form.addEventListener("input", pushIntent);
    form.addEventListener("submit", onSubmit);

    if (S.prefill && S.prefill.get) {
      S.prefill
        .get()
        .then(function (pf) {
          var f = form.elements;
          if (!pf) return;
          var c = pf.customer || {};
          if (c.name && !f["sco-name"].value) f["sco-name"].value = c.name;
          if (c.phone && !f["sco-phone"].value) f["sco-phone"].value = c.phone;
          if (c.email && f["sco-email"] && !f["sco-email"].value) f["sco-email"].value = c.email;
          var d = pf.destination || {};
          if (d.address && !f["sco-address"].value) f["sco-address"].value = d.address;
        })
        .catch(function () {});
    }
    var btn = $("[data-sco-submit]");
    btn.disabled = false;
  }

  function init() {
    var tries = 0;
    (function wait() {
      if (window.Scalev && window.Scalev.data && window.Scalev.data.get) return start();
      if (++tries > 40) return start(); // shows the "publish first" note
      setTimeout(wait, 100);
    })();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
