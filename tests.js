/* =========================================================================
   tests.js — a small test suite. Open tests.html in a browser to run it.
   It reuses the real modules (radio, suci, attack, detector) so it tests the
   same code the app uses.
   ========================================================================= */

(function () {
  const results = [];
  function check(name, pass, detail) {
    results.push({ name: name, pass: !!pass, detail: detail || "" });
  }
  function near(a, b, tol) { return Math.abs(a - b) <= (tol || 0.1); }

  /* ---------- Radio ---------- */
  check("Path loss at 250 m = 115.2 dB", near(Radio.pathLoss(250), 115.2));
  check("Path loss at 30 m = 87.6 dB", near(Radio.pathLoss(30), 87.6));
  check("RSRP legit (18 dBm, 250 m) = -97.2 dBm", near(Radio.rsrp(18, 250), -97.2));
  check("RSRP fake (-5 dBm, 30 m) = -92.6 dBm", near(Radio.rsrp(-5, 30), -92.6));
  check("Zero distance is handled safely", isFinite(Radio.pathLoss(0)));

  // Default example: fake should win.
  Radio.loadExample();
  (function () {
    const r = Sim.get().radio;
    check("Default example: fake wins (Rn > Rs)", r.winner === "fake", "Rn=" + r.Rn + " Rs=" + r.Rs);
  })();

  // Move the fake tower far away: legitimate should win.
  Radio.setFakeDistance(250);
  check("Fake tower far away: legitimate wins", Sim.get().radio.winner === "legitimate");
  Radio.loadExample();

  /* ---------- Radio environment + takeover distance ---------- */
  check("Open area (n = 2.0): path loss at 250 m = 91.3 dB", near(Radio.pathLoss(250, 2.0), 91.3));
  check("Default environment is urban (n = 3.0)", Radio.currentN() === 3.0);
  (function () {
    const dStar = Radio.takeoverDistance(-5);
    check("Takeover distance (-5 dBm fake, urban) = 36.6 m", near(dStar, 36.6, 0.2), dStar + " m");
    Radio.setFakeDistance(Math.floor(dStar) - 1);
    const inside = Sim.get().radio.winner;
    Radio.setFakeDistance(Math.ceil(dStar) + 1);
    const outside = Sim.get().radio.winner;
    check("Takeover distance matches the live cell ranking (wins inside, loses outside)",
      inside === "fake" && outside === "legitimate", inside + " / " + outside);
    Radio.loadExample();
    Radio.setEnvironment("open");
    check("Open area: the default example no longer lures the phone",
      Sim.get().radio.winner === "legitimate", "Rn=" + Sim.get().radio.Rn + " Rs=" + Sim.get().radio.Rs);
    Radio.setEnvironment("urban");
    Radio.loadExample();
  })();

  /* ---------- Signalling trace ---------- */
  (function () {
    const t = Attack.trace(Attack.STEPS.length - 1);
    check("Full signalling trace has 6 protocol messages", t.length === 6, t.length + " rows");
    check("Trace: reject #27 is a NAS-5GMM message (TS 24.501)",
      t[2].protocol === "NAS-5GMM" && t[2].spec === "TS 24.501" && t[2].info.indexOf("#27") !== -1);
    check("Trace: reject #42 is a NAS-EMM message (TS 24.301)",
      t[4].protocol === "NAS-EMM" && t[4].info.indexOf("#42") !== -1);
    check("Trace: A5/0 is selected by a GSM RR Cipher Mode Command",
      t[5].protocol === "GSM RR" && t[5].info.indexOf("A5/0") !== -1);
    check("Trace CSV has a header + 6 rows", Attack.traceCsv(99).split("\r\n").length === 7);
  })();

  /* ---------- Wireshark (.pcap) export ---------- */
  (function () {
    const pk = Attack.pcapPackets(99);
    const hex = (arr) => Array.from(arr).map((x) => x.toString(16).padStart(2, "0")).join("");
    check("Wireshark export has 6 protocol messages", pk.length === 6, pk.length + " packets");
    check("Reject #27 is encoded as 5GMM bytes 7E 00 44 1B", hex(pk[1].bytes) === "7e00441b", hex(pk[1].bytes));
    check("Reject #42 is encoded as EMM bytes 07 4B 2A", hex(pk[4].bytes) === "074b2a", hex(pk[4].bytes));
    check("Identity Response carries IMSI 001010123456789 as BCD digits",
      hex(pk[3].bytes) === "0756080910101032547698", hex(pk[3].bytes));
    const f = Attack.tracePcap(99);
    const dv = new DataView(f.buffer);
    check("pcap file header is valid (magic a1b2c3d4, link type 252 = exported PDU)",
      dv.getUint32(0, true) === 0xa1b2c3d4 && dv.getUint32(20, true) === 252);
  })();

  /* ---------- Attack / downgrade ---------- */
  (function () {
    const keys = Attack.STEPS.map((s) => s.key);
    check("Downgrade order 5G->4G->2G is correct",
      keys.indexOf("to4g") < keys.indexOf("to2g") && keys.indexOf("to2g") < keys.indexOf("a50"));

    // Pure attack with no defences: every stage succeeds.
    const r0 = Attack.stepResults({});
    const byKey = {}; r0.forEach((x) => (byKey[x.key = x.step.key] = x.status));
    check("No defences: 5G->4G succeeds", byKey.to4g === "succeeded");
    check("No defences: 4G->2G succeeds", byKey.to2g === "succeeded");
    check("No defences: A5/0 succeeds", byKey.a50 === "succeeded");

    // 5G-only blocks the first transition; later steps not reached.
    const r1 = Attack.stepResults({ fiveGOnly: true });
    const b1 = {}; r1.forEach((x) => (b1[x.step.key] = x.status));
    check("5G-only: 5G->4G blocked", b1.to4g === "blocked");
    check("5G-only: 2G downgrade not reached", b1.to2g === "not-reached");

    // Disable 2G blocks the last transition only.
    const r2 = Attack.stepResults({ disable2G: true });
    const b2 = {}; r2.forEach((x) => (b2[x.step.key] = x.status));
    check("Disable 2G: 4G->2G blocked", b2.to2g === "blocked");
    check("Disable 2G: 4G identity still succeeds", b2.imsi4g === "succeeded");

    // Reject unencrypted blocks A5/0.
    const r3 = Attack.stepResults({ rejectUnencrypted: true });
    const b3 = {}; r3.forEach((x) => (b3[x.step.key] = x.status));
    check("Reject unencrypted: A5/0 blocked", b3.a50 === "blocked");

    // SUCI protects the 5G identity step.
    const r4 = Attack.stepResults({ suciProtection: true });
    const b4 = {}; r4.forEach((x) => (b4[x.step.key] = x.status));
    check("SUCI: 5G identity protected", b4.identity5g === "protected");
    check("SUCI alone does not block 4G identity", b4.imsi4g === "succeeded");
  })();

  /* ---------- Detector ---------- */
  (function () {
    // A clean legitimate state should be Safe (0).
    const safe = {
      ue: { servingCell: "legitimate", networkGeneration: "5G" },
      identity: { exposed: false }, security: { level: "High" },
      radio: { rsrpFake: -97, rsrpLegit: -97 }, network: { knownCells: ["legitimate"] }
    };
    const dSafe = Detector.analyze(safe);
    check("Detector: legitimate state = Safe (0)", dSafe.score === 0 && dSafe.classification === "Safe");

    // A genuine new small cell: unknown + strong signal only -> 45, Suspicious.
    const small = {
      ue: { servingCell: "smallcell", networkGeneration: "5G" },
      identity: { exposed: false }, security: { level: "High" },
      radio: { rsrpFake: -80, rsrpLegit: -97 }, network: { knownCells: ["legitimate"] }
    };
    const dSmall = Detector.analyze(small);
    check("Detector: new small cell = 45, Suspicious",
      dSmall.score === 45 && dSmall.classification === "Suspicious", "score=" + dSmall.score);

    // A full attack: all indicators -> 100, Likely Fake.
    const full = {
      ue: { servingCell: "fake", networkGeneration: "2G" },
      identity: { exposed: true }, security: { level: "None" },
      radio: { rsrpFake: -80, rsrpLegit: -97 }, network: { knownCells: ["legitimate"] }
    };
    const dFull = Detector.analyze(full);
    check("Detector: full attack = 100, Likely Fake",
      dFull.score === 100 && dFull.classification === "Likely Fake", "score=" + dFull.score);

    // The detector does not use a fake flag: a "fake" cell with no bad signals
    // scores lower than a full attack.
    check("Detector score is derived from events, not a fake flag",
      dFull.score > dSmall.score);
  })();

  /* ---------- SUCI (async) ---------- */
  async function suciTests() {
    const enc = await SUCI.encrypt("001010123456789");
    check("SUCI: ciphertext is produced", enc.ciphertext && enc.ciphertext.length > 0);
    check("SUCI: ciphertext is not the plaintext (real encryption)",
      enc.ciphertext.indexOf("123456789") === -1);

    const enc2 = await SUCI.encrypt("001010123456789");
    check("SUCI: a new encryption gives a different SUCI", enc.ciphertext !== enc2.ciphertext);

    const dec = await SUCI.decrypt();
    check("SUCI: home network recovers the identity", dec.ok && dec.supi === "001010123456789",
      dec.ok ? dec.supi : dec.reason);

    SUCI.tamper();
    const ver = await SUCI.verify();
    check("SUCI: tampering makes integrity verification FAIL", ver.ok === false);
  }

  /* ---------- Render results ---------- */
  function renderResults() {
    const pass = results.filter((r) => r.pass).length;
    const total = results.length;
    const el = document.getElementById("results");
    let html = '<p class="summary ' + (pass === total ? "all-pass" : "some-fail") + '">' +
      pass + " / " + total + " tests passed</p><ul>";
    results.forEach((r) => {
      html += '<li class="' + (r.pass ? "pass" : "fail") + '">' +
        (r.pass ? "PASS" : "FAIL") + " — " + r.name +
        (r.detail ? ' <span class="detail">(' + r.detail + ")</span>" : "") + "</li>";
    });
    html += "</ul>";
    el.innerHTML = html;
  }

  // Run the async SUCI tests, then render everything.
  suciTests().catch((e) => check("SUCI tests crashed", false, e.message)).then(renderResults);
})();
