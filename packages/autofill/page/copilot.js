/*
 * Jopper page copilot. Plain browser JS (no bundler helpers) so it can be injected verbatim by both
 * the browser extension (chrome.scripting) and the Playwright runner (addInitScript / evaluate).
 *
 * Hard rules enforced here: it never submits a form and never clicks a button that looks like a final
 * send. It clicks "see more", Easy Apply and Next only when the extension asks. While it is filling,
 * it blocks submit events.
 */
(function () {
  if (window.__jopperCopilot && window.__jopperCopilot.version >= 5) return;

  var ATTR = "data-jopper-id";
  var counter = 0;
  var filling = false;

  document.addEventListener(
    "submit",
    function (e) {
      if (filling) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );

  function clean(s) {
    return (s || "").replace(/\s+/g, " ").replace(/\s*\*\s*$/, "").trim();
  }
  function text(el) {
    return el ? clean(el.textContent) : "";
  }
  function isVisible(el) {
    var r = el.getBoundingClientRect();
    var s = getComputedStyle(el);
    return (r.width > 0 || r.height > 0) && s.visibility !== "hidden" && s.display !== "none";
  }
  function ensureId(el) {
    var id = el.getAttribute(ATTR);
    if (!id) {
      id = "f" + ++counter;
      el.setAttribute(ATTR, id);
    }
    return id;
  }

  function labelFor(el) {
    var aria = el.getAttribute("aria-label");
    if (aria && clean(aria)) return clean(aria);
    var by = el.getAttribute("aria-labelledby");
    if (by) {
      var t = by
        .split(/\s+/)
        .map(function (id) {
          return text(document.getElementById(id));
        })
        .join(" ")
        .trim();
      if (t) return t;
    }
    if (el.id) {
      var l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l && text(l)) return text(l);
    }
    var wrap = el.closest("label");
    if (wrap && text(wrap)) return text(wrap);
    var node = el.parentElement;
    for (var i = 0; i < 4 && node; i++, node = node.parentElement) {
      var cand = node.querySelector("label, legend, [class*='label'], [class*='question'], [class*='Label']");
      if (cand && !cand.contains(el) && text(cand)) return text(cand);
    }
    return clean(el.getAttribute("placeholder") || el.getAttribute("name") || "");
  }

  function groupLabel(el) {
    var fs = el.closest("fieldset");
    var lg = fs && fs.querySelector("legend");
    if (lg && text(lg)) return text(lg);
    var group = el.closest("[role='radiogroup'], [role='group']");
    if (group) {
      var by = group.getAttribute("aria-labelledby");
      if (by && document.getElementById(by)) return text(document.getElementById(by));
      if (group.getAttribute("aria-label")) return clean(group.getAttribute("aria-label"));
    }
    var node = el.parentElement;
    for (var i = 0; i < 5 && node; i++, node = node.parentElement) {
      if (node.querySelectorAll("input[type='radio'], input[type='checkbox']").length > 1) {
        var cand = node.querySelector("label:not(:has(input)), legend, [class*='label'], [class*='question']");
        if (cand && text(cand)) return text(cand);
      }
    }
    return "";
  }

  function optionLabel(input) {
    if (input.id) {
      var l = document.querySelector('label[for="' + CSS.escape(input.id) + '"]');
      if (l) return text(l);
    }
    var wrap = input.closest("label");
    if (wrap) return text(wrap);
    return clean(input.value);
  }

  function pickRoot(selector) {
    if (selector) {
      var s = document.querySelector(selector);
      if (s) return s;
    }
    var dialogs = Array.prototype.slice.call(document.querySelectorAll("[role='dialog'], .jobs-easy-apply-modal"));
    for (var i = 0; i < dialogs.length; i++) {
      if (isVisible(dialogs[i]) && dialogs[i].querySelector("input, textarea, select")) return dialogs[i];
    }
    return document;
  }

  function blockers() {
    var found = [];
    var frames = document.querySelectorAll("iframe");
    for (var i = 0; i < frames.length; i++) {
      var src = frames[i].src || "";
      if (/recaptcha|hcaptcha|challenges\.cloudflare|turnstile|arkoselabs|funcaptcha/i.test(src) && !/size=invisible/.test(src)) {
        var r = frames[i].getBoundingClientRect();
        if (r.width >= 150 && r.height >= 50 && isVisible(frames[i])) found.push("captcha");
      }
    }
    if (document.querySelector(".h-captcha:not([data-size='invisible']), .cf-turnstile")) found.push("captcha");
    var pw = document.querySelectorAll("input[type='password']");
    for (var j = 0; j < pw.length; j++) if (isVisible(pw[j])) found.push("login");
    return found.filter(function (v, k, a) {
      return a.indexOf(v) === k;
    });
  }

  function scan(selector) {
    var root = pickRoot(selector);
    var fields = [];
    var seenGroups = {};
    var els = root.querySelectorAll("input, textarea, select");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var type = (el.tagName === "SELECT" ? "select" : el.tagName === "TEXTAREA" ? "textarea" : el.type || "text").toLowerCase();
      if (["hidden", "submit", "button", "image", "reset", "password", "search"].indexOf(type) >= 0) continue;
      if (el.disabled || el.readOnly) continue;
      if (type !== "file" && !isVisible(el)) continue;
      if (el.closest("[data-jopper-overlay]")) continue;
      if (type === "radio") {
        var key = el.name || ensureId(el);
        if (seenGroups[key]) continue;
        seenGroups[key] = true;
        var radios = el.name ? root.querySelectorAll('input[type="radio"][name="' + CSS.escape(el.name) + '"]') : [el];
        var opts = [];
        for (var k = 0; k < radios.length; k++) {
          ensureId(radios[k]);
          opts.push(optionLabel(radios[k]));
        }
        fields.push({
          fieldId: ensureId(el),
          label: groupLabel(el) || labelFor(el),
          type: "radio",
          name: el.name || "",
          required: Array.prototype.some.call(radios, function (r) { return r.required || r.getAttribute("aria-required") === "true"; }),
          options: opts,
          autocomplete: "",
          value: "",
        });
        continue;
      }
      var label = labelFor(el);
      if (type === "checkbox") {
        var gl = groupLabel(el);
        if (gl && gl !== label) label = gl + ": " + label;
      }
      var options = [];
      if (type === "select") {
        for (var o = 0; o < el.options.length; o++) {
          var opt = el.options[o];
          if (opt.value === "" && o === 0) continue;
          options.push(clean(opt.text));
        }
      }
      fields.push({
        fieldId: ensureId(el),
        label: label,
        type: el.getAttribute("role") === "combobox" ? "combobox" : type,
        name: el.name || el.id || "",
        required: el.required || el.getAttribute("aria-required") === "true",
        options: options,
        autocomplete: el.getAttribute("autocomplete") || "",
        value: type === "file" ? (el.files && el.files.length ? el.files[0].name : "") : type === "checkbox" ? String(el.checked) : el.value || "",
      });
    }
    return { url: location.href, fields: fields, blockers: blockers() };
  }

  function setNativeValue(el, value) {
    var proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) desc.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function norm(s) {
    return clean(s).toLowerCase();
  }

  function mark(el, color) {
    var target = el.type === "file" || el.type === "radio" ? el.closest("label, div") || el : el;
    target.style.outline = "2px solid " + color;
    target.style.outlineOffset = "2px";
  }

  function b64ToFile(f) {
    var bin = atob(f.base64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], f.name, { type: f.mime });
  }

  function fill(values, files) {
    filling = true;
    var done = [];
    var failed = [];
    try {
      (values || []).forEach(function (v) {
        var el = document.querySelector("[" + ATTR + '="' + v.fieldId + '"]');
        if (!el) return failed.push(v.fieldId);
        try {
          if (el.type === "radio") {
            var group = el.name ? document.querySelectorAll('input[type="radio"][name="' + CSS.escape(el.name) + '"]') : [el];
            var hit = Array.prototype.find.call(group, function (r) {
              return norm(optionLabel(r)) === norm(v.value) || norm(r.value) === norm(v.value);
            });
            if (!hit) return failed.push(v.fieldId);
            if (!hit.checked) hit.click();
            mark(hit, "#16a34a");
          } else if (el.type === "checkbox") {
            var want = /^(true|yes|si|sì|1|x)$/i.test(v.value.trim());
            if (el.checked !== want) el.click();
            mark(el, "#16a34a");
          } else if (el.tagName === "SELECT") {
            var match = Array.prototype.find.call(el.options, function (o) {
              return norm(o.text) === norm(v.value) || norm(o.value) === norm(v.value);
            });
            if (!match) return failed.push(v.fieldId);
            setNativeValue(el, match.value);
            mark(el, "#16a34a");
          } else if (el.type !== "file") {
            el.focus();
            setNativeValue(el, v.value);
            mark(el, "#16a34a");
          }
          done.push(v.fieldId);
        } catch (err) {
          failed.push(v.fieldId);
        }
      });
      (files || []).forEach(function (f) {
        if (!f.base64) return;
        var el = document.querySelector("[" + ATTR + '="' + f.fieldId + '"]');
        if (!el) return failed.push(f.fieldId);
        var dt = new DataTransfer();
        dt.items.add(b64ToFile(f));
        el.files = dt.files;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        mark(el, "#16a34a");
        done.push(f.fieldId);
      });
    } finally {
      filling = false;
    }
    return { done: done, failed: failed };
  }

  function highlight(fieldIds) {
    (fieldIds || []).forEach(function (id) {
      var el = document.querySelector("[" + ATTR + '="' + id + '"]');
      if (el) mark(el, "#f59e0b");
    });
  }

  function report(event) {
    try {
      if (typeof window.__jopperReport === "function") window.__jopperReport(JSON.stringify(event));
    } catch (e) {}
    try {
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id) chrome.runtime.sendMessage({ kind: "jopper", event: event });
    } catch (e) {}
  }

  // ---------------------------------------------------------------------------
  // Overlay (shadow DOM keeps page CSS out and ours in)
  // ---------------------------------------------------------------------------
  var host = null;
  var shadow = null;

  var STYLE =
    ":host{all:initial}*{box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}" +
    ".panel{position:fixed;z-index:2147483647;right:16px;bottom:16px;width:400px;max-width:calc(100vw - 32px);max-height:min(640px,calc(100vh - 32px));display:flex;flex-direction:column;background:#fff;color:#18181b;border:1px solid #e4e4e7;border-radius:14px;box-shadow:0 20px 50px -12px rgba(0,0,0,.25);font-size:13px;line-height:1.45}" +
    "@media (max-width:520px){.panel{right:8px;left:8px;bottom:8px;width:auto;max-width:none}}" +
    "header{padding:14px 16px 10px;border-bottom:1px solid #f4f4f5}h2{margin:0;font-size:14px;font-weight:600}p{margin:4px 0 0;color:#71717a}" +
    ".list{overflow:auto;padding:8px 16px;flex:1}.row{padding:8px 0;border-bottom:1px solid #f4f4f5}.row:last-child{border:0}" +
    ".top{display:flex;align-items:center;gap:8px}.top label{flex:1;font-weight:500}.tag{font-size:11px;padding:1px 6px;border-radius:999px;background:#f4f4f5;color:#52525b;white-space:nowrap}" +
    ".tag.warn{background:#fef3c7;color:#92400e}.tag.ok{background:#dcfce7;color:#166534}" +
    "input[type=text],textarea,select{width:100%;margin-top:6px;padding:6px 8px;border:1px solid #e4e4e7;border-radius:8px;font-size:13px;color:#18181b;background:#fff}textarea{min-height:60px;resize:vertical}" +
    ".why{font-size:11px;color:#a1a1aa;margin-top:4px}footer{display:flex;gap:8px;padding:12px 16px;border-top:1px solid #f4f4f5}" +
    "button{cursor:pointer;border-radius:8px;padding:8px 12px;font-size:13px;font-weight:500;border:1px solid #e4e4e7;background:#fff;color:#18181b}" +
    "button.primary{background:#18181b;border-color:#18181b;color:#fff;flex:1}.notice{margin:8px 16px 0;padding:8px 10px;border-radius:8px;background:#fef3c7;color:#92400e}" +
    "@media (prefers-color-scheme:dark){.panel{background:#18181b;color:#fafafa;border-color:#3f3f46}header,footer,.row{border-color:#27272a}input[type=text],textarea,select{background:#09090b;color:#fafafa;border-color:#3f3f46}button{background:#27272a;color:#fafafa;border-color:#3f3f46}button.primary{background:#fafafa;color:#18181b}.tag{background:#27272a;color:#d4d4d8}}";

  var SOURCE = { profile: "profilo", stored: "risposta salvata", user: "confermata da te", ai: "AI", document: "documento", none: "da compilare" };

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "className") n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(function (c) {
      if (c) n.appendChild(c);
    });
    return n;
  }

  function mount() {
    close();
    host = document.createElement("div");
    host.setAttribute("data-jopper-overlay", "");
    shadow = host.attachShadow({ mode: "open" });
    shadow.appendChild(el("style", { text: STYLE }));
    document.documentElement.appendChild(host);
    return shadow;
  }

  function close() {
    if (host) host.remove();
    host = null;
    shadow = null;
  }

  function message(title, body, tone) {
    var root = mount();
    var panel = el("div", { className: "panel", role: "status" }, [
      el("header", {}, [el("h2", { text: title }), el("p", { text: body })]),
      tone === "warn" ? el("div", { className: "notice", text: "Jopper si è fermato: completa tu questo passaggio." }) : null,
      el("footer", {}, [(function () { var b = el("button", { text: "Chiudi" }); b.onclick = close; return b; })()]),
    ]);
    root.appendChild(panel);
  }

  /**
   * payload: { applicationId, title, answers: [{fieldId,label,type,value,source,confidence,needsUser,reason,options}], files: [{fieldId,label,name,mime,base64?}] }
   */
  function review(payload) {
    var root = mount();
    var inputs = {};
    var list = el("div", { className: "list" });
    (payload.files || []).forEach(function (f) {
      list.appendChild(
        el("div", { className: "row" }, [
          el("div", { className: "top" }, [el("label", { text: f.label || "Allegato" }), el("span", { className: "tag ok", text: "file" })]),
          el("div", { className: "why", text: f.name }),
        ]),
      );
    });
    (payload.answers || []).forEach(function (a) {
      var include = el("input", { type: "checkbox", "aria-label": "Includi " + a.label });
      include.checked = Boolean(a.value) && !a.needsUser;
      var field;
      if (a.options && a.options.length) {
        field = el("select", { "aria-label": a.label });
        field.appendChild(el("option", { value: "", text: "—" }));
        a.options.forEach(function (o) {
          var opt = el("option", { value: o, text: o });
          if (norm(o) === norm(a.value)) opt.selected = true;
          field.appendChild(opt);
        });
      } else if (a.type === "textarea" || (a.value || "").length > 90) {
        field = el("textarea", { "aria-label": a.label });
        field.value = a.value || "";
      } else {
        field = el("input", { type: "text", "aria-label": a.label });
        field.value = a.value || "";
      }
      field.addEventListener("input", function () {
        include.checked = Boolean(field.value);
      });
      field.addEventListener("change", function () {
        include.checked = Boolean(field.value);
      });
      inputs[a.fieldId] = { field: field, include: include, answer: a };
      var tagClass = a.needsUser ? "tag warn" : a.source === "ai" ? "tag" : "tag ok";
      list.appendChild(
        el("div", { className: "row" }, [
          el("div", { className: "top" }, [include, el("label", { text: a.label + (a.required ? " *" : "") }), el("span", { className: tagClass, text: a.needsUser ? "richiede te" : SOURCE[a.source] || a.source })]),
          field,
          a.reason ? el("div", { className: "why", text: a.reason }) : null,
        ]),
      );
    });
    var confirm = el("button", { className: "primary", text: "Compila i campi selezionati" });
    var cancel = el("button", { text: "Annulla" });
    cancel.onclick = function (e) {
      if (!e.isTrusted) return;
      close();
      report({ type: "cancelled", applicationId: payload.applicationId });
    };
    confirm.onclick = function (e) {
      // Only a real user click confirms: page scripts cannot approve on the user's behalf.
      if (!e.isTrusted) return;
      var values = [];
      var confirmed = [];
      Object.keys(inputs).forEach(function (id) {
        var it = inputs[id];
        if (it.include.checked && it.field.value) {
          values.push({ fieldId: id, value: it.field.value });
          confirmed.push({ fieldId: id, label: it.answer.label, value: it.field.value, source: it.field.value === it.answer.value ? it.answer.source : "user" });
        }
      });
      var result = fill(values, payload.files);
      var pending = (payload.answers || []).filter(function (a) {
        return !values.some(function (v) { return v.fieldId === a.fieldId; });
      });
      highlight(pending.map(function (a) { return a.fieldId; }).concat(result.failed));
      report({
        type: "confirmed",
        applicationId: payload.applicationId,
        answers: confirmed,
        files: (payload.files || []).map(function (f) { return f.fieldId; }),
        failed: result.failed,
      });
      message(
        "Compilati " + result.done.length + " campi",
        (pending.length || result.failed.length ? "Campi evidenziati in arancione da completare: " + (pending.length + result.failed.length) + ". " : "") +
          "Controlla tutto sulla pagina e premi tu il pulsante di invio. Jopper non invia mai.",
      );
    };
    root.appendChild(
      el("div", { className: "panel", role: "dialog", "aria-label": "Jopper" }, [
        el("header", {}, [
          el("h2", { text: "Jopper · verifica prima di compilare" }),
          el("p", { text: (payload.title ? payload.title + " — " : "") + "Modifica o deseleziona le risposte. Nulla viene inviato." }),
        ]),
        list,
        el("footer", {}, [cancel, confirm]),
      ]),
    );
  }

  // ---------------------------------------------------------------------------
  // Job capture (used by the extension on LinkedIn and other pages the user is viewing)
  // ---------------------------------------------------------------------------
  function htmlToText(html) {
    var doc = new DOMParser().parseFromString("<div>" + (html || "") + "</div>", "text/html");
    doc.querySelectorAll("br").forEach(function (b) { b.replaceWith("\n"); });
    doc.querySelectorAll("p, li, h1, h2, h3, h4, div").forEach(function (b) { b.append("\n"); });
    return (doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
  }

  function first(selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var n = document.querySelector(selectors[i]);
      if (n && text(n)) return n;
    }
    return null;
  }

  var SUBMIT_TEXT = /submit|invia candidatura|send application|inoltra|conferma candidatura|bewerbung senden/i;

  function expandDetails() {
    var nodes = document.querySelectorAll("button, a[role='button']");
    for (var i = 0; i < nodes.length; i++) {
      var label = text(nodes[i]);
      if (label.length > 40 || !isVisible(nodes[i])) continue;
      if (/mostra tutto|mostra di più|see more|show more|visualizza altro|vedi altro|…\s*altro|\.\.\.\s*altro|^altro$/i.test(label)) nodes[i].click();
    }
  }

  function detailsRoot() {
    return (
      document.querySelector(".jobs-search__job-details, .jobs-details__main-content, .job-view-layout, [class*='jobs-search__job-details']") ||
      document.querySelector("main") ||
      document.body
    );
  }

  function jobIdFromHref(href) {
    var match = /\/jobs\/view\/(?:[^/?#]*-)?(\d+)/.exec(href || "");
    if (match) return match[1];
    try {
      var id = new URL(href, location.origin).searchParams.get("currentJobId");
      if (id && /^\d{5,}$/.test(id)) return id;
    } catch (e) {}
    return "";
  }

  function findListScroller() {
    var best = null;
    var bestScore = 0;
    document.querySelectorAll("div, ul, ol").forEach(function (el) {
      var style = getComputedStyle(el);
      if (!/auto|scroll/.test(style.overflowY)) return;
      var box = el.getBoundingClientRect();
      if (box.width < 180 || box.width > 620 || box.height < 220 || box.left > 640) return;
      if (el.scrollHeight < el.clientHeight + 80) return;
      var score = el.scrollHeight * (box.left < 80 ? 2 : 1);
      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    });
    return best;
  }

  function cardTitle(root) {
    var lines = ((root && root.innerText) || "").split("\n").map(clean).filter(Boolean);
    var titled = lines.find(function (line) {
      return line.length > 2 && line.length < 140 && !/^(salva|promosso|visualizzata|candidatura semplice|easy apply)$/i.test(line);
    });
    return titled || "";
  }

  function harvestList(scope, jobs, seen) {
    var nodes = (scope || document).querySelectorAll("a[href], [data-occludable-job-id], [data-job-id], [role='link']");
    nodes.forEach(function (el) {
      var id = el.getAttribute("data-occludable-job-id") || el.getAttribute("data-job-id") || jobIdFromHref(el.getAttribute("href") || "");
      if (!id || seen[id]) return;
      var card = el.closest("li, [data-occludable-job-id], [data-job-id]") || el;
      var title = cardTitle(card);
      if (title.length < 2) return;
      seen[id] = true;
      var lines = (card.innerText || "").split("\n").map(clean).filter(Boolean);
      var company = lines.find(function (line) { return line !== title && line.length > 1 && line.length < 80; }) || "";
      var blob = card.innerText || "";
      jobs.push({
        url: "https://www.linkedin.com/jobs/view/" + id + "/",
        title: title,
        company: company,
        location: lines.filter(function (line) { return line !== title && line !== company; })[0] || "",
        description: lines.slice(0, 8).join("\n"),
        remote: /\b(remote|da remoto)\b/i.test(blob) ? "remote" : /\b(hybrid|ibrido)\b/i.test(blob) ? "hybrid" : "unknown",
        easyApply: /candidatura semplice|easy apply/i.test(blob),
      });
    });
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  /** Scrolls the left-hand results list. LinkedIn only mounts the cards inside the viewport. */
  async function collectJobs() {
    var jobs = [];
    var seen = {};
    var scroller = findListScroller();
    if (!scroller) {
      harvestList(document, jobs, seen);
      return jobs;
    }
    scroller.scrollTop = 0;
    var lastCount = -1;
    var still = 0;
    for (var step = 0; step < 50 && still < 4; step++) {
      harvestList(scroller, jobs, seen);
      if (jobs.length === lastCount) still++;
      else still = 0;
      lastCount = jobs.length;
      var next = Math.min(scroller.scrollHeight, scroller.scrollTop + Math.max(240, scroller.clientHeight * 0.85));
      if (next === scroller.scrollTop) break;
      scroller.scrollTop = next;
      await sleep(280);
    }
    harvestList(scroller, jobs, seen);
    return jobs;
  }

  function clickMatching(pattern) {
    var nodes = document.querySelectorAll("button, a[role='button'], a.jobs-apply-button, button.jobs-apply-button");
    for (var i = 0; i < nodes.length; i++) {
      var label = text(nodes[i]);
      if (!label || label.length > 80 || !isVisible(nodes[i])) continue;
      if (SUBMIT_TEXT.test(label)) continue;
      if (pattern.test(label)) {
        nodes[i].click();
        return label;
      }
    }
    return "";
  }

  function externalApplyUrl() {
    var links = document.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var label = text(links[i]);
      var href = links[i].href || "";
      if (!href || href.indexOf("linkedin.com") !== -1) continue;
      if (/candidati|apply|candidatura/i.test(label) && label.length < 80) return href;
    }
    return "";
  }

  async function captureJob() {
    expandDetails();
    await sleep(500);
    var url = location.href;
    var current = new URL(url).searchParams.get("currentJobId");
    if (/(^|\.)linkedin\.com$/.test(location.hostname) && current) {
      url = "https://www.linkedin.com/jobs/view/" + current + "/";
    }
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < scripts.length; i++) {
      try {
        var data = JSON.parse(scripts[i].textContent || "");
        var items = [].concat(data && data["@graph"] ? data["@graph"] : data);
        var job = items.find(function (x) { return x && (x["@type"] === "JobPosting" || (Array.isArray(x["@type"]) && x["@type"].indexOf("JobPosting") >= 0)); });
        if (job && htmlToText(job.description).length >= 80) {
          var loc = [].concat(job.jobLocation || [])[0];
          var addr = loc && loc.address ? loc.address : {};
          var structured = htmlToText(job.description);
          var visible = ((detailsRoot() && detailsRoot().innerText) || "").trim();
          return {
            url: url,
            applyUrl: externalApplyUrl() || location.href,
            title: clean(job.title),
            company: clean(job.hiringOrganization && job.hiringOrganization.name),
            location: [addr.addressLocality, addr.addressCountry && (addr.addressCountry.name || addr.addressCountry)].filter(Boolean).join(", "),
            remote: job.jobLocationType === "TELECOMMUTE" ? "remote" : "unknown",
            description: visible.length > structured.length ? visible : structured,
          };
        }
      } catch (e) {}
    }
    var isLinkedIn = /(^|\.)linkedin\.com$/.test(location.hostname);
    var titleEl = isLinkedIn
      ? first([".job-details-jobs-unified-top-card__job-title", ".jobs-unified-top-card__job-title", ".t-24.job-details-jobs-unified-top-card__job-title", "h1"])
      : first(["h1", "[class*='job-title']", "[class*='JobTitle']"]);
    var companyEl = isLinkedIn
      ? first([".job-details-jobs-unified-top-card__company-name", ".jobs-unified-top-card__company-name", ".job-details-jobs-unified-top-card__primary-description a"])
      : null;
    var locEl = isLinkedIn
      ? first([".job-details-jobs-unified-top-card__primary-description-container .tvm__text", ".job-details-jobs-unified-top-card__bullet", ".jobs-unified-top-card__bullet"])
      : first(["[class*='location']", "[data-qa*='location']"]);
    var descEl = isLinkedIn
      ? first(["#job-details", ".jobs-description__content", ".jobs-box__html-content", ".jobs-description-content__text", "[class*='jobs-description']", ".jobs-search__job-details"])
      : first(["[class*='job-description']", "[class*='description']", "main", "article"]);
    var og = document.querySelector('meta[property="og:site_name"]');
    var description = descEl ? (descEl.innerText || descEl.textContent || "").trim() : "";
    if (description.length < 80 && isLinkedIn) {
      var paneText = ((detailsRoot() && detailsRoot().innerText) || "").trim();
      if (paneText.length > description.length) description = paneText;
    }
    var external = externalApplyUrl();
    var remote = /\b(remote|da remoto|full remote)\b/i.test(description.slice(0, 2000) + " " + text(locEl)) ? "remote" : /\b(hybrid|ibrido)\b/i.test(text(locEl)) ? "hybrid" : "unknown";
    return {
      url: url,
      applyUrl: external || location.href,
      title: text(titleEl) || clean(document.title),
      company: text(companyEl) || clean(og && og.getAttribute("content")) || location.hostname.replace(/^www\./, ""),
      location: text(locEl).split("·")[0].trim(),
      remote: remote,
      description: description,
    };
  }

  window.__jopperCopilot = {
    version: 5,
    scan: scan,
    fill: fill,
    review: review,
    message: message,
    close: close,
    highlight: highlight,
    captureJob: captureJob,
    collectJobs: collectJobs,
    blockers: blockers,
    fillAccount: function (email, password) {
      var filled = 0;
      document.querySelectorAll("input").forEach(function (el) {
        if (!isVisible(el) || el.disabled || el.readOnly) return;
        var type = (el.getAttribute("type") || "text").toLowerCase();
        var hint = [el.getAttribute("autocomplete"), el.name, el.id, el.getAttribute("aria-label"), el.placeholder].join(" ").toLowerCase();
        var isEmail = type === "email" || /e-?mail/.test(hint) || hint.indexOf("username") !== -1;
        var isPassword = type === "password";
        if (isEmail && email) {
          setNativeValue(el, email);
          mark(el, "#16a34a");
          filled++;
        } else if (isPassword && password) {
          setNativeValue(el, password);
          mark(el, "#16a34a");
          filled++;
        }
      });
      return filled;
    },
    openEasyApply: function () {
      return clickMatching(/candidatura semplice|easy apply/i);
    },
    clickContinue: function () {
      return clickMatching(/^(avanti|next|continua|review|continua a candidarti)$/i);
    },
  };
})();
