/**
 * Cod-form storefront runtime.
 *
 * Responsibilities:
 *   - Fetch form config from /apps/cod-form/form-config (Shopify App Proxy)
 *   - Render the form (popup or embed)
 *   - Handle OTP send/verify
 *   - Submit to /apps/cod-form/create-order
 *   - Capture abandoned forms (sendBeacon on unload + debounced on blur)
 *   - Fire client-side pixel events (Meta, TikTok, Google) when configured
 *
 * Notes:
 *   - Theme app extensions cannot bundle JS; this file is plain ES2015.
 *   - All requests use relative /apps/cod-form/* paths so they go through
 *     the Shopify App Proxy and are HMAC-verified server-side.
 */
(function () {
  "use strict";

  var PROXY = "/apps/cod-form";
  var configCache = null;
  var configFetch = null;

  function fetchConfig() {
    if (configCache) return Promise.resolve(configCache);
    if (configFetch) return configFetch;
    configFetch = fetch(PROXY + "/form-config", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r); })
      .then(function (cfg) { configCache = cfg; return cfg; });
    return configFetch;
  }

  // ----- Form HTML rendering -----
  function buildFormHtml(cfg, ctx) {
    var fields = (cfg.form && cfg.form.fields) || defaultFields();
    var headline = (cfg.form && cfg.form.headline) || "Complete your order";
    var submit = (cfg.form && cfg.form.submitText) || "Place order";
    var primary = (cfg.form && cfg.form.primaryColor) || "#111827";

    var html = '<form class="cod-form" data-cod-form>'
      + '<h2 id="cod-form-headline">' + escapeHtml(headline) + '</h2>'
      + '<div class="cod-form__product"><strong>' + escapeHtml(ctx.title) + '</strong> &times; '
      + '<input type="number" name="quantity" min="1" value="1" style="width:60px;display:inline-block;margin-left:6px;"></div>';

    fields.forEach(function (f) {
      html += '<div><label for="cod-' + f.key + '">' + escapeHtml(f.label) + (f.required ? ' *' : '') + '</label>';
      if (f.type === "textarea") {
        html += '<textarea id="cod-' + f.key + '" name="' + f.key + '" ' + (f.required ? "required" : "") + '></textarea>';
      } else {
        html += '<input id="cod-' + f.key + '" name="' + f.key + '" type="' + (f.type || "text") + '" '
          + (f.required ? "required" : "") + '>';
      }
      html += '</div>';
    });

    if (cfg.otpRequired) {
      html += '<div class="cod-form__otp-row">'
        + '<div style="flex:1"><label for="cod-otp">Verification code *</label>'
        + '<input id="cod-otp" name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" required></div>'
        + '<button type="button" data-cod-send-otp>Send code</button>'
        + '</div>';
    }

    html += '<div class="cod-form__upsells" data-cod-upsells></div>';
    html += '<div class="cod-form__error" data-cod-error hidden></div>';
    html += '<button type="submit" style="background:' + primary + '">' + escapeHtml(submit) + '</button>';
    html += '</form>';
    return html;
  }

  function defaultFields() {
    return [
      { key: "name", label: "Full name", type: "text", required: true },
      { key: "phone", label: "Phone", type: "tel", required: true },
      { key: "address1", label: "Address", type: "text", required: true },
      { key: "city", label: "City", type: "text", required: true },
      { key: "country", label: "Country", type: "text", required: true },
    ];
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  // ----- Modal helpers -----
  function ensureModal() {
    var m = document.getElementById("cod-form-modal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "cod-form-modal";
    m.className = "cod-form-modal";
    m.hidden = true;
    m.innerHTML = '<div class="cod-form-modal__backdrop" data-cod-close></div>'
      + '<div class="cod-form-modal__panel" role="dialog" aria-modal="true" aria-labelledby="cod-form-headline">'
      + '<button type="button" class="cod-form-modal__close" data-cod-close aria-label="Close">&times;</button>'
      + '<div class="cod-form-modal__body" data-cod-body></div>'
      + '</div>';
    document.body.appendChild(m);
    m.addEventListener("click", function (e) {
      if (e.target.matches("[data-cod-close]")) closeModal();
    });
    return m;
  }
  function openModal(html) {
    var m = ensureModal();
    m.querySelector("[data-cod-body]").innerHTML = html;
    m.hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    var m = document.getElementById("cod-form-modal");
    if (m) { m.hidden = true; document.body.style.overflow = ""; }
  }

  // ----- Submit + OTP + abandoned -----
  function attachFormHandlers(root, ctx, cfg) {
    var form = root.querySelector("[data-cod-form]");
    if (!form) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var qty = parseInt(fd.get("quantity") || "1", 10) || 1;
      var payload = {
        items: [{ variantId: ctx.variantGid, quantity: qty }],
        customer: {
          name: fd.get("name") || "",
          phone: fd.get("phone") || "",
          email: fd.get("email") || undefined,
        },
        shipping: {
          address1: fd.get("address1") || "",
          address2: fd.get("address2") || undefined,
          city: fd.get("city") || "",
          province: fd.get("province") || undefined,
          country: fd.get("country") || "",
          zip: fd.get("zip") || undefined,
        },
        notes: fd.get("notes") || undefined,
        utm: parseUtm(),
      };

      var btn = form.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;

      fetch(PROXY + "/create-order", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
        .then(function (res) {
          if (!res.ok || !res.body.ok) {
            showError(form, res.body.error || "Something went wrong");
            if (btn) btn.disabled = false;
            return;
          }
          firePixels(cfg, payload);
          form.innerHTML = '<div class="cod-form__success">Thank you! Order ' + escapeHtml(res.body.orderName || "") + ' placed. We will call you to confirm.</div>';
        })
        .catch(function () {
          showError(form, "Network error, please retry.");
          if (btn) btn.disabled = false;
        });
    });

    var sendBtn = form.querySelector("[data-cod-send-otp]");
    if (sendBtn) {
      sendBtn.addEventListener("click", function () {
        var phone = form.querySelector('[name="phone"]').value.trim();
        if (!phone) { showError(form, "Enter phone first"); return; }
        sendBtn.disabled = true; sendBtn.textContent = "Sending…";
        fetch(PROXY + "/otp/send", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: phone }),
        })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            sendBtn.disabled = false;
            sendBtn.textContent = j.ok ? "Resend" : "Send code";
            if (!j.ok) showError(form, j.error || "OTP failed");
          });
      });
    }

    // Capture abandoned form on unload
    var captured = false;
    function captureAbandoned() {
      if (captured) return;
      var fd = new FormData(form);
      var phone = fd.get("phone") || "";
      var email = fd.get("email") || "";
      if (!phone && !email) return;
      captured = true;
      var data = {
        phone: phone, email: email,
        name: fd.get("name") || "",
        address: [fd.get("address1"), fd.get("city"), fd.get("country")].filter(Boolean).join(", "),
        cart: [{ variantId: ctx.variantGid, quantity: parseInt(fd.get("quantity") || "1", 10) }],
        fields: Object.fromEntries(fd.entries()),
      };
      try {
        var blob = new Blob([JSON.stringify(data)], { type: "application/json" });
        navigator.sendBeacon(PROXY + "/abandoned", blob);
      } catch (_) { /* ignore */ }
    }
    window.addEventListener("pagehide", captureAbandoned);
    form.addEventListener("change", debounce(function () {
      // Reset captured flag so subsequent unload re-sends
      captured = false;
    }, 300));
  }

  function showError(form, msg) {
    var el = form.querySelector("[data-cod-error]");
    if (!el) return;
    el.hidden = false;
    el.textContent = humanize(msg);
  }
  function humanize(code) {
    return ({
      otp_required: "Please verify your phone first.",
      rate_limited: "Too many attempts, try again in a minute.",
      wrong_code: "That code is incorrect.",
      expired: "Verification code expired, request a new one.",
      bad_phone: "Please enter a valid phone number.",
      empty_cart: "Cart is empty.",
      missing_customer: "Please fill in your name and phone.",
      disabled: "COD is currently disabled by the merchant.",
    })[code] || code;
  }

  function debounce(fn, ms) {
    var t; return function () { clearTimeout(t); var a = arguments; t = setTimeout(function () { fn.apply(null, a); }, ms); };
  }

  function parseUtm() {
    var p = new URLSearchParams(location.search);
    var out = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) {
      var v = p.get(k); if (v) out[k] = v;
    });
    return out;
  }

  // ----- Client pixels (storefront-side) -----
  function firePixels(cfg, payload) {
    try {
      if (cfg.pixels && cfg.pixels.meta && window.fbq) {
        window.fbq("track", "Purchase", { currency: payload.currency || "USD", value: 0 });
      }
    } catch (_) {}
    try {
      if (cfg.pixels && cfg.pixels.tiktok && window.ttq) {
        window.ttq.track("CompletePayment");
      }
    } catch (_) {}
    try {
      if (cfg.pixels && cfg.pixels.google && window.gtag) {
        window.gtag("event", "purchase", { send_to: cfg.pixels.google });
      }
    } catch (_) {}
  }

  // ----- Entry: bind buttons + embeds -----
  function buildContext(el) {
    var variantId = el.getAttribute("data-variant-id");
    return {
      shop: el.getAttribute("data-shop"),
      productId: el.getAttribute("data-product-id"),
      variantId: variantId,
      variantGid: "gid://shopify/ProductVariant/" + variantId,
      title: el.getAttribute("data-product-title") || "",
      currency: el.getAttribute("data-currency") || "USD",
    };
  }

  function init() {
    document.querySelectorAll("[data-cod-button]").forEach(function (el) {
      var btn = el.querySelector(".cod-form-trigger");
      if (!btn) return;
      btn.addEventListener("click", function () {
        var ctx = buildContext(el);
        fetchConfig().then(function (cfg) {
          if (!cfg.enabled) return;
          openModal(buildFormHtml(cfg, ctx));
          var modal = document.getElementById("cod-form-modal");
          attachFormHandlers(modal, ctx, cfg);
        });
      });
    });

    document.querySelectorAll("[data-cod-embed]").forEach(function (el) {
      var ctx = buildContext(el);
      fetchConfig().then(function (cfg) {
        if (!cfg.enabled) {
          el.innerHTML = "";
          return;
        }
        el.innerHTML = buildFormHtml(cfg, ctx);
        attachFormHandlers(el, ctx, cfg);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
