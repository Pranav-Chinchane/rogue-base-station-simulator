/*
 * live.js — renders the "Live 5G Core" view from window.OPEN5GS_LIVE.
 *
 * The data is real (captured from the Open5GS backend, see live-data.js).
 * It renders from a static snapshot so it works offline and on GitHub
 * Pages. If the optional live bridge (backend/bridge) is running, the
 * "Refresh from live core" button pulls fresh data from it.
 */
(function () {
  "use strict";

  var BRIDGE_URL = "http://localhost:8787/api/live";

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c];
    });
  }
  function row(dt, dd) { return "<dt>" + esc(dt) + "</dt><dd>" + dd + "</dd>"; }

  function render(d) {
    if (!d) return;

    // Core status
    var core = el("live-core");
    if (core) {
      core.innerHTML =
        row("Core", esc(d.core.name)) +
        row("State", '<span class="ok-dot">' + esc(d.core.status) + "</span>") +
        row("Subscriber DB", d.core.mongo ? '<span class="ok-dot">MongoDB up</span>' : "—");
    }
    var nfs = el("live-nfs");
    if (nfs) {
      nfs.innerHTML = (d.core.networkFunctions || [])
        .map(function (n) { return '<span class="nf-chip">' + esc(n) + "</span>"; })
        .join("");
    }

    // Tower
    var tw = el("live-tower");
    if (tw) {
      tw.innerHTML =
        row("Role", esc(d.tower.role)) +
        row("Software", esc(d.tower.software)) +
        row("PLMN (MCC/MNC)", esc(d.tower.plmn)) +
        row("TAC", esc(d.tower.tac)) +
        row("Cell identity (NCI)", esc(d.tower.nci)) +
        row("gNB IP", esc(d.tower.ip)) +
        row("NG Setup", '<span class="ok-dot">' + esc(d.tower.ngSetup) + "</span>");
    }

    // Subscriber
    var sub = el("live-sub");
    if (sub) {
      var s = d.subscriber;
      sub.innerHTML =
        "<tr><td>IMSI</td><td class='hex'>" + esc(s.imsi) + "</td></tr>" +
        "<tr><td>Key (K)</td><td class='hex'>" + esc(s.k) + "</td></tr>" +
        "<tr><td>OPc</td><td class='hex'>" + esc(s.opc) + "</td></tr>" +
        "<tr><td>APN</td><td class='hex'>" + esc(s.apn) + "</td></tr>";
    }

    renderSuci(currentSuciMode);

    // Trace
    var tr = el("live-trace");
    if (tr) {
      var head = "<tr><th>#</th><th>Time</th><th>From</th><th>To</th><th>Protocol</th><th>Message</th></tr>";
      var body = (d.trace || []).map(function (p) {
        return "<tr>" +
          "<td>" + esc(p.no) + "</td>" +
          "<td>" + (p.t * 1000).toFixed(0) + " ms</td>" +
          "<td>" + esc(p.from) + "</td>" +
          "<td>" + esc(p.to) + "</td>" +
          "<td class='p-5g'>" + esc(p.proto) + "</td>" +
          "<td>" + esc(p.info) + "</td>" +
          "</tr>";
      }).join("");
      tr.innerHTML = head + body;
    }

    var cap = el("live-captured");
    if (cap) cap.textContent = "Captured " + d.capturedAt + " · source: " + d.source;
  }

  function row2(k, v) {
    return '<div class="suci-cell"><span>' + esc(k) + "</span><b>" + v + "</b></div>";
  }

  var currentSuciMode = "null";

  function renderSuci(mode) {
    var d = window.OPEN5GS_LIVE;
    var suci = el("live-suci");
    if (!d || !suci) return;
    var u = mode === "protected" ? d.suciProtected : d.suci;
    if (!u) return;
    currentSuciMode = mode;

    var leakClass = u.leaked ? "leak-bad" : "leak-ok";
    var lastCell, verdict, raw;
    if (u.leaked) {
      lastCell = row2("MSIN", '<b class="' + leakClass + '">' + esc(u.msin) + "</b>");
      verdict = "Full IMSI: <b>" + esc(u.fullImsi) + "</b><br>" +
        "IMSI exposed in clear — the fake tower learns exactly who you are.";
      raw = "decoded SUCI: <code>" + esc(u.raw) + "</code>";
    } else {
      lastCell = row2("Scheme output", '<b class="' + leakClass + '" style="font-size:11px">' +
        esc((u.schemeOutput || "").slice(0, 24)) + "…</b>");
      verdict = "No IMSI on the wire — only an ephemeral key + ciphertext.<br>" +
        "SUCI Profile A conceals the identity; the fake tower learns nothing.";
      raw = "ECC ephemeral public key: <code>" + esc(u.eccPublicKey) + "</code>";
    }

    suci.innerHTML =
      '<div class="suci-grid">' +
        row2("SUPI format", esc(u.supiFormat)) +
        row2("Type of identity", esc(u.typeOfIdentity)) +
        row2("Protection scheme", '<b class="' + leakClass + '">' + esc(u.protectionScheme) + "</b>") +
        row2("Routing indicator", esc(u.routingIndicator)) +
        row2("MCC / MNC", esc(u.mcc) + " / " + esc(u.mnc)) +
        lastCell +
      "</div>" +
      '<div class="suci-verdict ' + leakClass + '">' + verdict + "</div>" +
      '<div class="suci-raw">' + raw + "</div>";

    var card = el("live-suci-card");
    if (card) card.classList.toggle("is-leak", !!u.leaked);

    var toggle = el("live-suci-toggle");
    if (toggle) {
      [].forEach.call(toggle.querySelectorAll(".seg-btn"), function (b) {
        b.classList.toggle("active", b.getAttribute("data-suci") === mode);
      });
    }
  }

  function refresh() {
    var msg = el("live-refresh-msg");
    if (msg) msg.textContent = "Contacting live core…";
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 2500);
    fetch(BRIDGE_URL, { signal: ctrl.signal })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        clearTimeout(timer);
        window.OPEN5GS_LIVE = data;
        render(data);
        if (msg) msg.textContent = "Updated live from the core.";
      })
      .catch(function () {
        clearTimeout(timer);
        if (msg) msg.textContent =
          "Live bridge not running — showing the captured snapshot. (Start backend/bridge to enable live refresh.)";
      });
  }

  document.addEventListener("DOMContentLoaded", function () {
    render(window.OPEN5GS_LIVE);
    var btn = el("live-refresh");
    if (btn) btn.addEventListener("click", refresh);
    var toggle = el("live-suci-toggle");
    if (toggle) {
      toggle.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest(".seg-btn") : null;
        if (b && b.getAttribute("data-suci")) renderSuci(b.getAttribute("data-suci"));
      });
    }
  });
})();
