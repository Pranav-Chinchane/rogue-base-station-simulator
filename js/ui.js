/* =========================================================================
   ui.js — connects the shared state to the screen.

   Responsibilities in Stage 1:
     - switch between the five views (navigation)
     - render the status panel and event log FROM the state
     - wire the Start and Reset buttons
   The UI never stores simulation data itself; it always reads from Sim.
   ========================================================================= */

/* ---- Navigation: show one view, highlight its nav button. ---- */
function showView(name) {
  // Hide all views, show the chosen one.
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  const view = $("view-" + name);
  if (view) view.classList.add("active");

  // Highlight the matching nav button.
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === name);
  });
}

/* ---- Render the status panel from the current state. ----
   A small helper sets the text and a colour class (good/warn/bad/info). */
function setStatus(id, text, cls) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = cls || "";   // reset then apply the colour class
}

function renderStatus(state) {
  // Network generation: 5G is strong (good), 2G is weak (bad).
  const gen = state.ue.networkGeneration;
  const genClass = gen === "5G" ? "v-good" : gen === "4G" ? "v-warn" : "v-bad";
  setStatus("st-network", gen, genClass);

  // Serving tower: legitimate (info) vs fake (bad).
  const cell = state.ue.servingCell;
  const cellText = cell === "legitimate" ? "Legitimate" : cell === "fake" ? "Fake" : "None";
  setStatus("st-tower", cellText, cell === "fake" ? "v-bad" : "v-info");

  // Identity protection.
  const prot = state.identity.exposed
    ? "Exposed"
    : state.defences.suciProtection || state.identity.protectionEnabled
      ? "Protected"
      : "Unprotected";
  setStatus("st-protection", prot,
    prot === "Exposed" ? "v-bad" : prot === "Protected" ? "v-good" : "v-warn");

  // Security level.
  const lvl = state.security.level;
  const lvlClass = lvl === "High" ? "v-good" : lvl === "Medium" ? "v-warn" : "v-bad";
  setStatus("st-security", lvl, lvlClass);

  // Device + attack stage.
  setStatus("st-device", state.ue.id, "v-info");
  setStatus("st-stage", state.attack.stage, "");
}

/* ---- Render the event log from the state (newest at the bottom). ---- */
function renderEventLog(state) {
  const list = $("eventlog");
  if (!list) return;

  if (state.events.length === 0) {
    list.innerHTML = '<li class="empty">No events yet. Press “Start Simulation”.</li>';
    return;
  }

  list.innerHTML = "";
  state.events.forEach((e) => {
    const li = document.createElement("li");
    const time = document.createElement("span");
    time.className = "time";
    time.textContent = e.time;
    const msg = document.createElement("span");
    msg.className = "msg";
    msg.textContent = e.message;
    li.appendChild(time);
    li.appendChild(msg);
    list.appendChild(li);
  });

  // Keep the newest event in view.
  list.scrollTop = list.scrollHeight;
}

/* ---- Radio Lab rendering ---- */

/* Set the text content of an element by id (small helper). */
function setText(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}

/* Position the fake tower on the map by its distance: nearer distance moves
   it closer to the phone. Then draw the two signal lines and colour the
   serving link. This is a schematic, so positions are illustrative. */
function renderRadioMap(state) {
  const r = state.radio;
  const uePt = { x: 300, y: 320 };

  // Fake tower distance (5..300 m) -> pixel offset from the phone (60..230 px).
  const fd = state.towers.fake.distance;
  const frac = clamp((fd - 5) / (300 - 5), 0, 1);
  const fakePx = 60 + frac * 170;
  // Place the fake tower up and to the right of the phone.
  const fake = { x: 300 + fakePx * 0.75, y: 320 - fakePx * 0.75 };
  const tf = $("tower-fake");
  if (tf) tf.setAttribute("transform", "translate(" + (fake.x - 470) + "," + (fake.y - 110) + ")");

  // Draw lines from the phone to each tower.
  const ll = $("line-legit");
  if (ll) { ll.setAttribute("x1", uePt.x); ll.setAttribute("y1", uePt.y); ll.setAttribute("x2", 90); ll.setAttribute("y2", 150); }
  const lf = $("line-fake");
  if (lf) { lf.setAttribute("x1", uePt.x); lf.setAttribute("y1", uePt.y); lf.setAttribute("x2", fake.x); lf.setAttribute("y2", fake.y); }

  // Highlight the serving link.
  if (ll) ll.classList.toggle("serving", state.ue.servingCell === "legitimate");
  if (lf) lf.classList.toggle("serving", state.ue.servingCell === "fake");

  setText("map-dist-legit", state.towers.legitimate.distance + " m");
  setText("map-dist-fake", fd + " m");

  // Serving sentence under the map.
  let line;
  if (r.reselecting) {
    line = "Reselecting… the fake cell is stronger; the phone is about to switch.";
  } else if (state.ue.servingCell === "fake") {
    line = "The phone is camped on the FAKE cell.";
  } else {
    line = "The phone is camped on the legitimate cell.";
  }
  setText("serving-line", line);
  const sl = $("serving-line");
  if (sl) sl.className = "serving-line " + (state.ue.servingCell === "fake" ? "v-bad" : "v-info");
}

/* Fill the calculation table and the result sentence. */
function renderRadioCalc(state) {
  const r = state.radio;
  setText("c-lpow", state.towers.legitimate.power);
  setText("c-fpow", state.towers.fake.power);
  setText("c-ldist", state.towers.legitimate.distance);
  setText("c-fdist", state.towers.fake.distance);
  setText("c-lpl", r.plLegit);
  setText("c-fpl", r.plFake);
  setText("c-lrsrp", r.rsrpLegit);
  setText("c-frsrp", r.rsrpFake);
  setText("c-rs", "Rs = " + r.Rs);
  setText("c-rn", "Rn = " + r.Rn);

  const res = $("radio-result");
  if (res) {
    if (!r.fakeUsable && r.winner === "legitimate") {
      res.textContent = "The fake tower's signal is below the usable threshold, so the phone stays on the legitimate cell.";
      res.className = "result v-info";
    } else if (r.winner === "fake") {
      res.textContent = "Fake wins: Rn (" + r.Rn + ") > Rs (" + r.Rs + "). A closer, weaker tower beats a stronger, distant one.";
      res.className = "result v-bad";
    } else {
      res.textContent = "Legitimate wins: Rs (" + r.Rs + ") ≥ Rn (" + r.Rn + "). The fake tower is not strong enough yet.";
      res.className = "result v-info";
    }
  }
}

/* Draw the "fake RSRP vs distance" line graph with the takeover point marked.
   Built as raw SVG so it needs no library and works offline. */
function renderRadioGraph(state) {
  const svg = $("radio-graph");
  if (!svg) return;
  const data = Radio.graphData();

  const W = 600, H = 240, m = { l: 48, r: 16, t: 16, b: 34 };
  const xMin = 5, xMax = 300;
  const yMin = -130, yMax = -60;
  const X = (d) => m.l + (d - xMin) / (xMax - xMin) * (W - m.l - m.r);
  const Y = (v) => m.t + (yMax - v) / (yMax - yMin) * (H - m.t - m.b);

  let out = "";
  // axes
  out += '<line x1="' + m.l + '" y1="' + Y(yMin) + '" x2="' + (W - m.r) + '" y2="' + Y(yMin) + '" class="axis"/>';
  out += '<line x1="' + m.l + '" y1="' + m.t + '" x2="' + m.l + '" y2="' + Y(yMin) + '" class="axis"/>';
  // y ticks
  for (let v = -120; v <= -60; v += 20) {
    out += '<line x1="' + (m.l - 4) + '" y1="' + Y(v) + '" x2="' + m.l + '" y2="' + Y(v) + '" class="axis"/>';
    out += '<text x="' + (m.l - 8) + '" y="' + (Y(v) + 4) + '" class="glabel" text-anchor="end">' + v + '</text>';
  }
  // x ticks
  for (let d = 50; d <= 300; d += 50) {
    out += '<line x1="' + X(d) + '" y1="' + Y(yMin) + '" x2="' + X(d) + '" y2="' + (Y(yMin) + 4) + '" class="axis"/>';
    out += '<text x="' + X(d) + '" y="' + (Y(yMin) + 18) + '" class="glabel" text-anchor="middle">' + d + '</text>';
  }
  out += '<text x="' + (m.l + (W - m.l - m.r) / 2) + '" y="' + (H - 4) + '" class="glabel" text-anchor="middle">Fake tower distance (m)</text>';

  // the RSRP curve
  let path = "";
  data.forEach((p, i) => { path += (i ? "L" : "M") + X(p.distance) + " " + Y(p.rsrp); });
  out += '<path d="' + path + '" class="gline"/>';

  // threshold where fake would overtake: Rn > Rs  ->  rsrpFake - qoffset > rsrpLegit + qhyst
  const target = state.radio.rsrpLegit + state.config.qhyst + state.config.qoffset;
  out += '<line x1="' + m.l + '" y1="' + Y(target) + '" x2="' + (W - m.r) + '" y2="' + Y(target) + '" class="gthresh"/>';
  out += '<text x="' + (W - m.r) + '" y="' + (Y(target) - 6) + '" class="glabel" text-anchor="end">takeover level</text>';

  // current fake position dot
  const cx = X(clamp(state.towers.fake.distance, xMin, xMax));
  const cy = Y(clamp(state.radio.rsrpFake, yMin, yMax));
  out += '<circle cx="' + cx + '" cy="' + cy + '" r="5" class="gdot"/>';

  svg.innerHTML = out;
}

/* Turn an RSRP in dBm into a friendly 0-100% strength (−120 dBm = empty,
   −60 dBm = full). This is only for the plain-language bars, not the math. */
function rsrpToPercent(dbm) {
  return clamp(round((dbm + 120) / 60 * 100, 0), 0, 100);
}

/* Signal bars + verdict banner + the plain "why" sentence. */
function renderRadioPlain(state) {
  const r = state.radio;
  const pL = rsrpToPercent(r.rsrpLegit);
  const pF = rsrpToPercent(r.rsrpFake);

  const lf = $("sig-legit-fill"); if (lf) lf.style.width = pL + "%";
  const ff = $("sig-fake-fill");  if (ff) ff.style.width = pF + "%";
  setText("sig-legit-dbm", r.rsrpLegit + " dBm");
  setText("sig-fake-dbm", r.rsrpFake + " dBm");

  // Verdict banner.
  const v = $("radio-verdict");
  if (v) {
    if (r.reselecting) {
      v.innerHTML = '<span class="v-dot"></span> Switching — the fake tower is now stronger';
      v.className = "verdict pending";
    } else if (state.ue.servingCell === "fake") {
      v.innerHTML = '<span class="v-dot"></span> Phone is camped on the FAKE tower';
      v.className = "verdict danger";
    } else {
      v.innerHTML = '<span class="v-dot"></span> Phone is camped on the legitimate tower';
      v.className = "verdict safe";
    }
  }

  // Plain-language "why" sentence under the bars.
  let plain;
  if (r.rsrpFake > r.rsrpLegit) {
    plain = "The phone hears the FAKE tower louder (it is closer), so it switches to it — even though the fake tower is weaker.";
  } else {
    plain = "The phone still hears the legitimate tower louder. Drag the fake tower closer to change that.";
  }
  setText("sig-plain", plain);
}

/* Environment selector + the "how close must the fake tower be?" table. */
function renderRadioAnalysis(state) {
  const key = state.config.environment;
  const env = Radio.ENVIRONMENTS[key];
  document.querySelectorAll("#radio-env .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.env === key);
  });
  setText("val-env", "n = " + env.n.toFixed(1));
  setText("c-n", env.label.toLowerCase() + ", n = " + env.n.toFixed(1));

  const legit = state.towers.legitimate;
  setText("tk-intro", "Legitimate tower: " + legit.power + " dBm at " + legit.distance +
    " m (" + state.radio.rsrpLegit + " dBm at the phone), " + env.label.toLowerCase() +
    " environment. A fake tower closer than the distance below wins the cell ranking.");

  const body = $("tk-body");
  if (body) {
    body.innerHTML = "";
    Radio.takeoverTable().forEach((row) => {
      const tr = document.createElement("tr");
      if (row.power === state.towers.fake.power) tr.className = "tk-now";
      tr.innerHTML = "<td>" + row.power + " dBm</td><td>" + row.distance + " m</td>";
      body.appendChild(tr);
    });
  }
}

function renderRadio(state) {
  renderRadioMap(state);
  renderRadioCalc(state);
  renderRadioGraph(state);
  renderRadioPlain(state);
  renderRadioAnalysis(state);
  // keep slider value labels in sync
  setText("val-fpower", state.towers.fake.power + " dBm");
  setText("val-fdist", state.towers.fake.distance + " m");
  setText("val-ldist", state.towers.legitimate.distance + " m");
}

/* Let the user drag the fake tower on the map to change its distance.
   We map the pointer position (in SVG user coordinates) back to a distance
   in metres, the inverse of the placement in renderRadioMap. */
function enableTowerDrag() {
  const svg = $("radio-map");
  const tower = $("tower-fake");
  if (!svg || !tower || !svg.createSVGPoint) return;

  const phone = { x: 300, y: 320 };
  let dragging = false;

  function toUser(evt) {
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX; pt.y = evt.clientY;
    const ctm = svg.getScreenCTM();
    return ctm ? pt.matrixTransform(ctm.inverse()) : null;
  }

  function moveTo(evt) {
    const loc = toUser(evt);
    if (!loc) return;
    // Placement used: offsetPx = 60 + frac*170; x = phone.x + offsetPx*0.75,
    // y = phone.y − offsetPx*0.75. Invert using both components (average).
    const fromX = (loc.x - phone.x) / 0.75;
    const fromY = (phone.y - loc.y) / 0.75;
    const offsetPx = clamp((fromX + fromY) / 2, 60, 230);
    const frac = (offsetPx - 60) / 170;
    const dist = round(5 + frac * (300 - 5), 0);
    Radio.setFakeDistance(dist);
    syncRadioSliders(Sim.get());
  }

  tower.addEventListener("pointerdown", (e) => {
    dragging = true;
    tower.setPointerCapture(e.pointerId);
    moveTo(e);
    e.preventDefault();
  });
  tower.addEventListener("pointermove", (e) => { if (dragging) moveTo(e); });
  const stop = (e) => {
    if (!dragging) return;
    dragging = false;
    try { tower.releasePointerCapture(e.pointerId); } catch (_) {}
  };
  tower.addEventListener("pointerup", stop);
  tower.addEventListener("pointercancel", stop);
}

/* Set a slider's current position from the state (used at startup). */
function syncRadioSliders(state) {
  const f = (id, v) => { const el = $(id); if (el) el.value = v; };
  f("sl-fpower", state.towers.fake.power);
  f("sl-fdist", state.towers.fake.distance);
  f("sl-ldist", state.towers.legitimate.distance);
}

/* ---- Identity Lab rendering ----
   Both messages are shown at once as a short conversation, with a plain
   verdict banner and a concrete "what the attacker captured" box. */
function renderIdentity(state) {
  const id = state.identity;
  const scn = id.scenario;

  // Highlight the active scenario button.
  document.querySelectorAll("#identity-scenarios .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.scenario === scn);
  });

  const msgs = id.messages || [];
  const req = msgs[0], resp = msgs[1];

  // Request bubble (tower -> phone).
  if (req) {
    setText("m1-name", req.name);
    setText("m1-content", req.content);
  }
  // Response bubble (phone -> tower) — highlight red when a real ID leaks.
  if (resp) {
    setText("m2-name", resp.name);
    setText("m2-content", resp.content);
    setText("id-note", resp.note);
  }

  // Did the permanent identity leak? (SUCI/"SUCI only"/"—" means it did not.)
  const leaked = !!(resp && resp.visible && resp.visible !== "—" && resp.visible !== "SUCI only");
  const bubble = $("m2-bubble");
  if (bubble) bubble.className = "bubble phone" + (leaked ? " leak" : " safe");

  // Verdict banner.
  const v = $("id-verdict");
  if (v) {
    if (scn === "4g") {
      v.innerHTML = '<span class="v-dot"></span> Your permanent ID (IMSI) was captured in the clear';
      v.className = "verdict danger";
    } else if (scn === "5g-null") {
      v.innerHTML = '<span class="v-dot"></span> Null scheme: your permanent ID (SUPI) leaked';
      v.className = "verdict danger";
    } else {
      v.innerHTML = '<span class="v-dot"></span> Protected: the attacker only got scrambled text';
      v.className = "verdict safe";
    }
  }

  // Concrete "attacker's notebook" capture line.
  const cap = $("id-capture");
  if (cap) {
    if (leaked) {
      cap.innerHTML = 'Captured: <code>' + (resp.visible) + '</code>';
      cap.className = "capture bad";
    } else {
      cap.innerHTML = 'Captured: <code>encrypted SUCI</code> — useless without the home network key';
      cap.className = "capture ok";
    }
  }

  // One-line attacker summary.
  const atk = $("identity-attacker");
  if (atk) {
    const r = Identity.attackerResult(scn);
    atk.textContent = r.text;
    atk.className = "attacker " + r.cls;
  }

  // Play the exchange as a staged reveal when the scenario changes.
  animateIdentity(scn);
}

/* When a scenario is picked, reveal it as a live exchange: the tower's request
   is shown first, then the phone's reply, then the verdict and capture — so
   each scenario plays out instead of appearing all at once. */
const _idAnim = { scn: null, timers: [] };
function animateIdentity(scn) {
  if (_idAnim.scn === scn) return;          // only (re)play on a real change
  _idAnim.scn = scn;
  _idAnim.timers.forEach(clearTimeout);
  _idAnim.timers = [];

  const resp = $("m2-bubble"), ver = $("id-verdict"), cap = $("id-capture"),
        note = $("id-note"), atk = $("identity-attacker");
  const show = (el) => { if (el) { el.style.opacity = "1"; el.style.transform = "none"; } };
  const hide = (el) => { if (el) { el.style.opacity = "0"; el.style.transform = "translateY(8px)"; } };

  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { [resp, ver, cap, note, atk].forEach(show); return; }

  [resp, ver, cap, note, atk].forEach(hide);          // request (m1) stays visible
  _idAnim.timers.push(setTimeout(() => { show(resp); show(note); }, 650));
  _idAnim.timers.push(setTimeout(() => { show(ver); show(cap); show(atk); }, 1300));
}

/* ---- Downgrade Lab rendering ---- */
function renderDowngrade(state) {
  const idx = state.attack.stepIndex;

  // Security meter.
  const pct = Attack.securityPercent(state.security.level);
  const fill = $("dg-meter");
  if (fill) {
    fill.style.width = pct + "%";
    fill.className = "meter-fill " +
      (pct >= 100 ? "m-good" : pct >= 60 ? "m-warn" : pct > 0 ? "m-low" : "m-bad");
  }
  setText("dg-sec-label", state.security.level);

  // Timeline: one entry per step, the current one highlighted.
  const tl = $("dg-timeline");
  if (tl) {
    tl.innerHTML = "";
    Attack.STEPS.forEach((step, i) => {
      if (step.key === "done") return;
      const li = document.createElement("li");
      li.className = "tl-item" +
        (i === idx ? " current" : "") + (i < idx ? " past" : "");
      li.innerHTML = '<span class="tl-net">' + step.network + '</span>' +
        '<span class="tl-title">' + step.title + '</span>';
      tl.appendChild(li);
    });
  }

  // Current step message.
  const step = idx >= 0 ? Attack.STEPS[idx] : null;
  if (step) {
    setText("dg-from", step.msg.from || "—");
    setText("dg-to", step.msg.to || "—");
    setText("dg-net", step.network);
    setText("dg-name", step.msg.name);
    setText("dg-cause", step.msg.cause || "—");
    setText("dg-content", step.msg.content || "—");
    setText("dg-result", step.result);
  } else {
    setText("dg-from", "—"); setText("dg-to", "—"); setText("dg-net", "5G");
    setText("dg-name", "Not started");
    setText("dg-cause", "—"); setText("dg-content", "—");
    setText("dg-result", "Press Next or Run full scenario to begin.");
  }

  // Signalling trace: every message up to the current step.
  const tb = $("dg-trace");
  if (tb) {
    const rows = Attack.trace(idx);
    if (!rows.length) {
      tb.innerHTML = '<tr class="trace-empty"><td colspan="8">No messages yet. Press Next or Run full scenario.</td></tr>';
    } else {
      tb.innerHTML = rows.map((r) => {
        const cls = r.network === "5G" ? "p-5g" : r.network === "4G" ? "p-4g" : "p-2g";
        return "<tr><td>" + r.no + "</td><td>" + r.time + "</td><td>" + r.source +
          "</td><td>" + r.destination + '</td><td class="' + cls + '">' + r.protocol +
          "</td><td>" + r.spec + "</td><td>" + r.info + '</td><td class="hex">' + r.hex + "</td></tr>";
      }).join("");
    }
  }
  const ex = $("dg-export"); if (ex) ex.disabled = idx < 0;
  const pc = $("dg-pcap"); if (pc) pc.disabled = Attack.pcapPackets(idx).length === 0;

  // Button states.
  const p = $("dg-prev"), n = $("dg-next");
  if (p) p.disabled = idx < 0;
  if (n) n.disabled = idx >= Attack.STEPS.length - 1;

  // Run / Stop toggle label reflects whether the animation is playing.
  const full = $("dg-full");
  if (full) full.textContent = state.attack.playing ? "Stop" : "Run full scenario";
}

/* ---- Defence Lab + Detector rendering ---- */
function renderDefence(state) {
  // Keep the switches in sync with the state.
  const set = (id, on) => { const el = $(id); if (el) el.checked = on; };
  set("df-suci", state.defences.suciProtection);
  set("df-2g", state.defences.disable2G);
  set("df-5g", state.defences.fiveGOnly);
  set("df-enc", state.defences.rejectUnencrypted);

  // Detector dial + classification.
  const det = state.detection;
  setText("det-num", det.score);
  const cls = $("det-class");
  if (cls) {
    cls.textContent = det.classification;
    cls.className = "det-class " +
      (det.classification === "Likely Fake" ? "v-bad" : det.classification === "Suspicious" ? "v-warn" : "v-good");
  }
  const dial = $("det-dial");
  if (dial) {
    const colour = det.score >= 60 ? "var(--red)" : det.score >= 30 ? "var(--orange)" : "var(--green)";
    dial.style.background = "conic-gradient(" + colour + " " + (det.score * 3.6) + "deg, var(--bg-3) 0deg)";
  }

  // Triggered indicators.
  const list = $("det-list");
  if (list) {
    const inds = det.indicators || [];
    if (inds.length === 0) {
      list.innerHTML = '<li class="muted">No suspicious indicators. Press “Rerun attack”.</li>';
    } else {
      list.innerHTML = "";
      inds.forEach((i) => {
        const li = document.createElement("li");
        li.innerHTML = '<span class="det-pts">+' + i.points + '</span><span>' + i.name +
          ' — <span class="muted">' + i.why + '</span></span>';
        list.appendChild(li);
      });
    }
  }

  // Suggested actions.
  const sug = $("det-suggest");
  if (sug) {
    const items = det.suggestions || [];
    sug.innerHTML = items.length
      ? '<h3 class="sub">Suggested actions</h3><ul>' + items.map((s) => "<li>" + s + "</li>").join("") + "</ul>"
      : "";
  }

  // Comparison matrix.
  const tbody = document.querySelector("#df-matrix tbody");
  if (tbody) {
    const rows = Defence.matrix();
    tbody.innerHTML = "";
    rows.forEach((row) => {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td>" + row.label + "</td>" +
        '<td class="' + row.vulnerable.cls + '">' + row.vulnerable.text + "</td>" +
        '<td class="' + row.protected.cls + '">' + row.protected.text + "</td>";
      tbody.appendChild(tr);
    });
  }

  // Plain-language note under the matrix.
  setText("df-matrix-note", Defence.note());
}

/* "Replay attack": sweep down the matrix rows so the user sees the attack run
   step by step against the current defences. */
function flashMatrix() {
  const rows = Array.from(document.querySelectorAll("#df-matrix tbody tr"));
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return;
  rows.forEach((r, i) => {
    r.classList.remove("flash");
    setTimeout(() => {
      r.classList.add("flash");
      setTimeout(() => r.classList.remove("flash"), 520);
    }, i * 240);
  });
}

/* ---- Walkthrough rendering (the animated story) ---- */
function renderWalk(state) {
  const i = state.walk.index;
  const stage = Walk.STAGES[i];
  if (!stage) return;

  // Stage progress dots.
  const dots = $("w-stages");
  if (dots && dots.children.length !== Walk.STAGES.length) {
    dots.innerHTML = "";
    Walk.STAGES.forEach((st, idx) => {
      const li = document.createElement("li");
      li.textContent = st.title;
      li.addEventListener("click", () => Walk.goTo(idx));
      dots.appendChild(li);
    });
  }
  if (dots) {
    Array.from(dots.children).forEach((li, idx) => {
      li.className = idx === i ? "current" : idx < i ? "past" : "";
    });
  }

  // Light up the active flow lines; dim the rest.
  ["p-legit1", "p-legit2", "p-attack", "p-exfil"].forEach((id) => {
    const el = $(id);
    if (el) el.classList.toggle("on", stage.lines.indexOf(id) !== -1);
  });

  // Highlight the serving node.
  const ue = $("n-ue"), real = $("n-real"), fake = $("n-fake");
  if (real) real.classList.toggle("active", stage.serving === "legitimate");
  if (fake) fake.classList.toggle("active", stage.serving === "fake");
  if (ue) ue.classList.toggle("exposed", stage.exposed);

  // Broadcasting signal waves pulse from the fake tower while it is serving.
  const waves = $("w-waves");
  if (waves) waves.classList.toggle("on", stage.serving === "fake");

  // Step counter in the narration header.
  setText("w-step", "Step " + (i + 1) + " of " + Walk.STAGES.length);

  // Phone network label, coloured by generation.
  const net = $("w-ue-net");
  if (net) {
    net.textContent = stage.net;
    net.setAttribute("class", "wn-sub " +
      (stage.net === "5G" ? "t-good" : stage.net === "4G" ? "t-warn" : "t-bad"));
  }

  // Narration.
  setText("w-title", stage.title);
  setText("w-narr", stage.narr);
  setText("w-attack", stage.attack || "—");
  setText("w-defense", stage.defense);
  const arow = $("w-attack-row");
  if (arow) arow.style.display = stage.attack ? "" : "none";

  // Play / pause icon (inline SVG so it renders the same in every browser).
  const play = $("w-play");
  if (play) {
    play.innerHTML = state.walk.playing
      ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 5h3v10H6zM11 5h3v10h-3z"/></svg>'
      : '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 5l8 5-8 5z"/></svg>';
  }

  // Animate the labelled packet(s) for this stage so the step is visible.
  animateWalkPackets(stage);
}

/* Drive one (or a sequence of) labelled packets along the diagram paths for the
   current stage. A packet is a dot + text label that travels in the stage's
   direction, so the viewer sees exactly what moves and where at each step. */
const _walkPkt = { raf: null, key: null };
function animateWalkPackets(stage) {
  const layer = $("w-packet-layer");
  if (!layer) return;

  // Only (re)build when the stage actually changes (render runs on every notify).
  if (_walkPkt.key === stage.key && _walkPkt.raf) return;
  _walkPkt.key = stage.key;
  if (_walkPkt.raf) { cancelAnimationFrame(_walkPkt.raf); _walkPkt.raf = null; }
  layer.innerHTML = "";

  const segs = stage.anim || [];
  if (!segs.length) return;

  const NS = "http://www.w3.org/2000/svg";
  const g = document.createElementNS(NS, "g");
  const dot = document.createElementNS(NS, "circle");
  dot.setAttribute("r", "7");
  const lbl = document.createElementNS(NS, "text");
  lbl.setAttribute("text-anchor", "middle");
  lbl.setAttribute("y", "-13");
  g.appendChild(dot); g.appendChild(lbl);
  layer.appendChild(g);

  let si = -1, path = null, len = 0;
  function loadSeg(i) {
    const seg = segs[i];
    path = $(seg.path);
    len = path ? path.getTotalLength() : 0;
    g.setAttribute("class", "packet pk-" + seg.cls);
    lbl.textContent = seg.label;
  }

  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) {
    // No motion: park the packet mid-path with its label so the step is still legible.
    loadSeg(0);
    if (path) { const p = path.getPointAtLength(len / 2); g.setAttribute("transform", "translate(" + p.x + "," + p.y + ")"); }
    return;
  }

  const DUR = 1300, GAP = 320;
  let segStart = null;
  loadSeg(0); si = 0;

  function frame(now) {
    if (segStart === null) segStart = now;
    const seg = segs[si];
    const elapsed = now - segStart;
    const prog = Math.min(elapsed / DUR, 1);
    const t = seg.dir === "rev" ? (1 - prog) : prog;
    if (path && len) {
      const pt = path.getPointAtLength(t * len);
      g.setAttribute("transform", "translate(" + pt.x + "," + pt.y + ")");
    }
    // soft fade in at the start and out at the end of each trip
    g.style.opacity = prog < 0.12 ? (prog / 0.12) : prog > 0.88 ? ((1 - prog) / 0.12) : 1;

    if (elapsed >= DUR + GAP) {        // move to the next trip (loops)
      si = (si + 1) % segs.length;
      loadSeg(si);
      segStart = now;
    }
    _walkPkt.raf = requestAnimationFrame(frame);
  }
  _walkPkt.raf = requestAnimationFrame(frame);
}

/* ---- The single render function: redraw everything from the state. ----
   Called once at startup and again after every state change. Having one
   place that renders from state is what keeps the views from drifting. */
function render(state) {
  renderStatus(state);
  renderEventLog(state);
  renderWalk(state);
  renderRadio(state);
  renderIdentity(state);
  renderDowngrade(state);
  renderDefence(state);
}

/* ---- SUCI crypto button handlers (async, use the Web Crypto API). ----
   These drive the three-step flow: encrypt (phone) -> tamper (attacker,
   optional) -> decrypt (home network). Each sets the plain status line. ---- */

function suciStatus(text, cls) {
  const s = $("su-status");
  if (s) { s.textContent = text; s.className = "suci-status " + (cls || ""); }
}

/* Animate the identity travelling across the three SUCI lanes.
   step 1 = phone encrypts, 2 = attacker tampers, 3 = home decrypts (ok=true/false). */
function suciFlow(step, ok) {
  const phone = $("su-lane-phone"), wire = $("su-lane-wire"), home = $("su-lane-home");
  const arrows = document.querySelectorAll(".suci-flow .lane-arrow");
  [phone, wire, home].forEach((l) => l && l.classList.remove("active", "fail"));
  arrows.forEach((a) => a.classList.remove("flow"));

  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Replay a CSS animation by removing the class, forcing reflow, re-adding it.
  const reveal = (id) => {
    const el = $(id); if (!el || reduce) return;
    el.classList.remove("reveal"); void el.offsetWidth; el.classList.add("reveal");
  };
  if (reduce) return;

  if (step === 1) {
    phone && phone.classList.add("active");
    if (arrows[0]) arrows[0].classList.add("flow");
    setTimeout(() => { wire && wire.classList.add("active"); reveal("su-ct"); }, 260);
    setTimeout(() => { if (arrows[0]) arrows[0].classList.remove("flow"); }, 1700);
  } else if (step === 2) {
    wire && wire.classList.add("fail"); reveal("su-ct");
  } else if (step === 3) {
    wire && wire.classList.add("active");
    if (arrows[1]) arrows[1].classList.add("flow");
    setTimeout(() => {
      if (arrows[1]) arrows[1].classList.remove("flow");
      if (ok) { home && home.classList.add("active"); } else { home && home.classList.add("fail"); }
      reveal("su-dec");
    }, 720);
  }
}

async function generateSuci() {
  try {
    const out = await SUCI.encrypt(Sim.get().identity.supi);
    setText("su-supi", out.supi);
    setText("su-eph", out.ephPub);
    setText("su-secret", out.sharedSecret);
    setText("su-enc", out.encKey);
    setText("su-ct", out.ciphertext);
    setText("su-mac", out.mac);
    setText("su-dec", "—");
    setText("su-wire-cap", "Scrambled SUCI — useless to the attacker");
    Sim.get().identity.suci = out.suci;
    Sim.logEvent("SUCI generated (identity encrypted).");
    suciStatus("Step 1 done: the phone scrambled " + out.supi + " into a SUCI. On the wire the attacker sees only the scrambled text. Now press step 3 to let the home network decrypt it — or step 2 to tamper first.", "ok");
    suciFlow(1);
    Sim.notify();
  } catch (err) {
    suciStatus("Crypto error: " + err.message, "bad");
  }
}

async function decryptSuci() {
  const r = await SUCI.decrypt();
  if (r.ok) {
    setText("su-dec", r.supi);
    suciStatus("Step 3 done: integrity check passed, and the home network unscrambled the SUCI back to " + r.supi + ". The attacker still learned nothing.", "ok");
    Sim.logEvent("Home network decrypted the SUCI successfully.");
  } else {
    setText("su-dec", "rejected");
    suciStatus("Step 3: integrity check FAILED — the message was altered on the wire, so the home network rejects it. (" + r.reason + ")", "bad");
    Sim.logEvent("SUCI decryption/verification failed.");
  }
  suciFlow(3, r.ok);
}

function tamperSuci() {
  if (SUCI.tamper()) {
    setText("su-wire-cap", "Tampered — one byte changed");
    setText("su-dec", "—");
    suciStatus("Step 2 done: the attacker flipped one byte of the SUCI on the wire. Now press step 3 — the integrity check must fail.", "warn");
    suciFlow(2);
    Sim.logEvent("SUCI ciphertext tampered with.");
  } else {
    suciStatus("Press step 1 first to create a SUCI, then you can tamper with it.", "warn");
  }
}

/* ---- Wire everything once the page is ready.
   `defer` guarantees the DOM exists before this runs. ---- */
function initUI() {
  // Navigation clicks.
  $("nav").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-btn");
    if (btn) showView(btn.dataset.view);
  });

  // Reset: clear the scenario (works from any view).
  $("btn-reset").addEventListener("click", () => {
    Sim.reset();
  });

  // Radio Lab sliders. 'input' fires live as the user drags.
  $("sl-fpower").addEventListener("input", (e) => Radio.setFakePower(e.target.value));
  $("sl-fdist").addEventListener("input", (e) => Radio.setFakeDistance(e.target.value));
  $("sl-ldist").addEventListener("input", (e) => Radio.setLegitDistance(e.target.value));
  $("btn-radio-example").addEventListener("click", () => {
    Radio.loadExample();
    syncRadioSliders(Sim.get());
  });

  // Radio environment (path-loss exponent).
  $("radio-env").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (btn) Radio.setEnvironment(btn.dataset.env);
  });

  // Drag the fake tower on the map to change its distance.
  enableTowerDrag();

  // "Show the math" toggle: reveal the calculation table + graph on demand.
  const mathBtn = $("btn-math"), mathWrap = $("radio-math");
  if (mathBtn && mathWrap) {
    mathBtn.addEventListener("click", () => {
      const show = mathWrap.hasAttribute("hidden");
      if (show) mathWrap.removeAttribute("hidden"); else mathWrap.setAttribute("hidden", "");
      mathBtn.setAttribute("aria-expanded", String(show));
      mathBtn.textContent = show ? "Hide the calculation" : "Show the calculation";
    });
  }

  // Identity Lab: scenario selection + stepper.
  $("identity-scenarios").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (btn) Identity.setScenario(btn.dataset.scenario);
  });

  // SUCI crypto buttons. These are async (Web Crypto returns promises).
  $("su-gen").addEventListener("click", generateSuci);
  $("su-again").addEventListener("click", generateSuci);
  $("su-decrypt").addEventListener("click", decryptSuci);
  $("su-tamper").addEventListener("click", tamperSuci);

  // Downgrade Lab controls. Manual actions cancel any running auto-play.
  $("dg-prev").addEventListener("click", () => { Attack.stopAuto(); Attack.prev(); });
  $("dg-next").addEventListener("click", () => { Attack.stopAuto(); Attack.next(); });
  $("dg-reset").addEventListener("click", () => { Attack.stopAuto(); Attack.reset(); });
  $("dg-full").addEventListener("click", () => Attack.runFull());
  $("dg-export").addEventListener("click", () => {
    const csv = Attack.traceCsv(Sim.get().attack.stepIndex);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "signalling-trace.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    Sim.logEvent("Signalling trace exported as CSV.");
  });
  $("dg-pcap").addEventListener("click", () => {
    const idx = Sim.get().attack.stepIndex;
    const n = Attack.pcapPackets(idx).length;
    const url = URL.createObjectURL(new Blob([Attack.tracePcap(idx)], { type: "application/vnd.tcpdump.pcap" }));
    const a = document.createElement("a");
    a.href = url; a.download = "rogue-bts-attack.pcap";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    Sim.logEvent("Exported " + n + " protocol messages for Wireshark (.pcap).");
  });

  // Walkthrough player controls.
  $("w-play").addEventListener("click", () => Walk.togglePlay());
  $("w-next").addEventListener("click", () => { Walk.pause(); Walk.next(); });
  $("w-prev").addEventListener("click", () => { Walk.pause(); Walk.prev(); });
  $("w-reset").addEventListener("click", () => Walk.reset());

  // Defence Lab: switches + rerun.
  $("df-suci").addEventListener("change", (e) => Defence.toggle("suciProtection", e.target.checked));
  $("df-2g").addEventListener("change", (e) => Defence.toggle("disable2G", e.target.checked));
  $("df-5g").addEventListener("change", (e) => Defence.toggle("fiveGOnly", e.target.checked));
  $("df-enc").addEventListener("change", (e) => Defence.toggle("rejectUnencrypted", e.target.checked));
  $("df-rerun").addEventListener("click", () => { Defence.rerun(); flashMatrix(); });

  // Redraw whenever the state changes.
  Sim.onChange(render);

  // Set up the opening Identity scenario.
  Identity.setScenario("4g");

  // Compute the opening radio values so the Radio Lab is populated
  // even before "Start Simulation" is pressed.
  Radio.recompute();
  syncRadioSliders(Sim.get());

  // Initialise the scenario and open on the Walkthrough (the main view).
  Sim.init();
  showView("walk");
  render(Sim.get());
}

document.addEventListener("DOMContentLoaded", initUI);
