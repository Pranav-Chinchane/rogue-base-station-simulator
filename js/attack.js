/* =========================================================================
   attack.js — the downgrade attack engine (Downgrade Lab + Defence Lab).

   The attack is a fixed, ordered list of steps. Each step names the simulated
   message that drives it, the network and security level it leads to, and the
   defence (if any) that would block it. This single list is the finite state
   machine: the Downgrade Lab walks through it, and the Defence Lab reruns it
   with defences applied.

   All messages and transitions are SIMULATED. Real phones vary by model,
   configuration and protocol state; this is a teaching model, not a claim that
   these exact messages force every phone to downgrade.
   ========================================================================= */

const Attack = (function () {

  /* Each step. `blockedBy` is the defence switch that stops it (Defence Lab). */
  const STEPS = [
    { key: "start", title: "Initial 5G connection", network: "5G", security: "High",
      msg: { from: "Phone", to: "Fake 5G tower", name: "Registration Request", cause: "", content: "SUCI (protected)",
            proto: "NAS-5GMM", spec: "TS 24.501", channel: "UL / UL-DCCH" },
      result: "The phone is camped on the fake 5G cell. Identity is protected by SUCI.",
      blockedBy: null },

    { key: "identity5g", title: "Identity exposure attempt (5G)", network: "5G", security: "High",
      msg: { from: "Fake 5G tower", to: "Phone", name: "Identity Request", cause: "", content: "SUCI concealed",
            proto: "NAS-5GMM", spec: "TS 24.501", channel: "DL / DL-DCCH",
            // Identity Request, identity type = SUCI
            pdus: [{ dissector: "nas-5gs", hex: "7e005b01", label: "Identity Request (SUCI)" }] },
      result: "With SUCI, only the concealed identity is visible. With the null scheme, the SUPI would leak.",
      blockedBy: null },

    { key: "to4g", title: "5G → 4G downgrade", network: "4G", security: "Medium",
      msg: { from: "Fake 5G tower", to: "Phone", name: "Registration Reject", cause: "#27 (N1 mode not allowed)", content: "Unprotected",
            proto: "NAS-5GMM", spec: "TS 24.501", channel: "DL / DL-DCCH",
            // Registration Reject, 5GMM cause #27 (0x1b)
            pdus: [{ dissector: "nas-5gs", hex: "7e00441b", label: "Registration Reject #27" }] },
      result: "The phone disables 5G and searches for 4G. (In the referenced study, cause #27 moved all 7 tested phones.)",
      blockedBy: "fiveGOnly" },

    { key: "imsi4g", title: "4G identity request", network: "4G", security: "Medium",
      msg: { from: "Fake 4G tower", to: "Phone", name: "Identity Request / Response", cause: "", content: "IMSI in clear",
            proto: "NAS-EMM", spec: "TS 24.301", channel: "DL+UL / DCCH",
            // Identity Request (type IMSI), then Identity Response carrying the
            // IMSI 001010123456789 as BCD digits (mobile identity, odd digit count).
            pdus: [{ dissector: "nas-eps", hex: "075501", label: "Identity Request (IMSI)" },
                   { dissector: "nas-eps", hex: "0756080910101032547698", label: "Identity Response (IMSI)" }] },
      result: "The IMSI is captured. SUCI does not help here, because 4G has no SUCI.",
      blockedBy: null },

    { key: "to2g", title: "4G → 2G downgrade", network: "2G", security: "Low",
      msg: { from: "Fake 4G tower", to: "Phone", name: "Tracking Area Update Reject", cause: "#42 (severe network failure)", content: "Unprotected",
            proto: "NAS-EMM", spec: "TS 24.301", channel: "DL / DL-DCCH",
            // Tracking Area Update Reject, EMM cause #42 (0x2a)
            pdus: [{ dissector: "nas-eps", hex: "074b2a", label: "TAU Reject #42" }] },
      result: "The phone falls back to 2G. (Cause #42 moved all 7 tested phones in the study.)",
      blockedBy: "disable2G" },

    { key: "a50", title: "2G without ciphering", network: "2G", security: "None",
      msg: { from: "Fake 2G tower", to: "Phone", name: "Cipher Mode Command", cause: "", content: "A5/0 (no encryption)",
            proto: "GSM RR", spec: "TS 44.018", channel: "DL / SDCCH",
            // RR Cipher Mode Command, cipher mode setting SC = 0 (no ciphering)
            pdus: [{ dissector: "gsm_a_dtap", hex: "063500", label: "Cipher Mode Command (A5/0)" }] },
      result: "The fake 2G tower selects A5/0. There is no encryption; the attacker can read traffic.",
      blockedBy: "rejectUnencrypted" },

    { key: "done", title: "Attack complete", network: "2G", security: "None",
      msg: { from: "", to: "", name: "—", cause: "", content: "" },
      result: "The device was moved from protected 5G to unencrypted 2G.",
      blockedBy: null }
  ];

  /* Map a security level to a percentage for the meter. */
  function securityPercent(level) {
    return { High: 100, Medium: 60, Low: 30, None: 0 }[level] || 0;
  }

  /* --- Walkthrough (Downgrade Lab): the PURE attack, no defences. --- */

  function reset() {
    const s = Sim.get();
    s.attack.stepIndex = -1;
    s.attack.completed = false;
    s.ue.networkGeneration = "5G";
    s.ue.servingCell = "fake";
    s.security.level = "High";
    s.identity.exposed = false;
    s.attack.stage = "INITIALIZED";
    Sim.logEvent("Downgrade scenario reset to initial 5G.");
    Sim.notify();
  }

  /* Apply a step's effect to the shared state. */
  function applyStep(step) {
    const s = Sim.get();
    s.ue.networkGeneration = step.network;
    s.security.level = step.security;
    s.attack.stage = step.key.toUpperCase();
    if (step.key === "imsi4g") s.identity.exposed = true;
    if (step.key === "done") s.attack.completed = true;
  }

  function next() {
    const s = Sim.get();
    if (s.attack.stepIndex >= STEPS.length - 1) return;
    s.attack.stepIndex++;
    const step = STEPS[s.attack.stepIndex];
    applyStep(step);
    Sim.logEvent("Downgrade step: " + step.title + ".");
    Sim.notify();
  }

  function prev() {
    const s = Sim.get();
    if (s.attack.stepIndex <= 0) { reset(); return; }
    s.attack.stepIndex--;
    // Re-apply all steps up to the new index so state stays consistent.
    s.ue.networkGeneration = "5G"; s.security.level = "High"; s.identity.exposed = false;
    for (let i = 0; i <= s.attack.stepIndex; i++) applyStep(STEPS[i]);
    Sim.notify();
  }

  /* Animated run: advance one step every tick so the meter falls and the
     timeline moves generation by generation, instead of jumping to the end.
     A timer token lets any manual action (Next/Prev/Reset) cancel it. */
  let autoTimer = null;
  const STEP_MS = 1500;

  function stopAuto() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    const s = Sim.get();
    if (s.attack.playing) { s.attack.playing = false; Sim.notify(); }
  }

  function runFull() {
    // Clicking again while it is playing stops it.
    if (autoTimer) { stopAuto(); return; }

    reset();
    const s = Sim.get();
    s.attack.playing = true;
    Sim.notify();

    autoTimer = setInterval(function () {
      const st = Sim.get();
      if (st.attack.stepIndex >= STEPS.length - 1) {
        stopAuto();
        Sim.logEvent("Ran the full downgrade scenario (5G → 2G).");
        Sim.notify();
        return;
      }
      next();   // advances one step and notifies (redraws the view)
    }, STEP_MS);
  }

  /* --- Defended rerun (Defence Lab): compute each step's status given the
     current defence switches. A blocked transition means later steps that
     depend on it are "not reached". --- */
  function stepResults(defences) {
    const results = [];
    let reachable = true;

    STEPS.forEach((step) => {
      if (step.key === "done") return;

      let status;
      if (!reachable) {
        status = "not-reached";
      } else if (step.blockedBy && defences[step.blockedBy]) {
        status = "blocked";
        // A blocked network transition stops the chain beyond it.
        if (step.key === "to4g" || step.key === "to2g") reachable = false;
      } else if (step.key === "identity5g" && defences.suciProtection) {
        status = "protected";   // SUCI prevents the 5G null-scheme leak
      } else {
        status = "succeeded";
      }
      results.push({ step: step, status: status });
    });

    return results;
  }

  /* Signalling trace: the messages sent so far, Wireshark-style.
     One row per step up to the current one. Times are simulated (1.5 s apart,
     the same pace as the animated run). */
  function trace(upToIndex) {
    const rows = [];
    for (let i = 0; i <= upToIndex && i < STEPS.length; i++) {
      const st = STEPS[i];
      if (st.key === "done") continue;
      rows.push({
        no: rows.length + 1,
        time: (rows.length * STEP_MS / 1000).toFixed(3),
        source: st.msg.from,
        destination: st.msg.to,
        protocol: st.msg.proto,
        spec: st.msg.spec,
        channel: st.msg.channel,
        info: st.msg.name + (st.msg.cause ? " — cause " + st.msg.cause : "") +
              (st.msg.content ? " [" + st.msg.content + "]" : ""),
        network: st.network,
        hex: (st.msg.pdus || []).map((d) => d.hex.toUpperCase().replace(/(..)(?!$)/g, "$1 ")).join(" / ") || "—"
      });
    }
    return rows;
  }

  /* The trace as CSV text (for the Export button and for the report). */
  function traceCsv(upToIndex) {
    const head = ["No", "Time (s)", "Source", "Destination", "Protocol", "3GPP spec", "Channel", "Info", "Bytes (hex)"];
    const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
    const lines = [head.map(q).join(",")];
    trace(upToIndex).forEach((r) => {
      lines.push([r.no, r.time, r.source, r.destination, r.protocol, r.spec, r.channel, r.info, r.hex].map(q).join(","));
    });
    return lines.join("\r\n");
  }

  /* ---- Wireshark export ----
     Builds a classic .pcap file (libpcap format) whose link type is
     252 = LINKTYPE_WIRESHARK_UPPER_PDU ("exported PDU"). Each packet starts
     with a tag naming the Wireshark dissector to use ("nas-5gs", "nas-eps",
     "gsm_a_dtap"), followed by the real 3GPP message bytes, so Wireshark
     decodes the messages itself. Nothing is captured from a radio: the
     simulator generates the messages and Wireshark is the independent analyser.
     Registration Request is not exported (its full encoding is not modelled). */
  const PCAP_BASE_SEC = 1767225600;   // fixed start time: 2026-01-01 00:00:00 UTC

  function hexToBytes(hex) {
    const out = [];
    for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
    return out;
  }

  /* The packets up to a step: [{ timeSec, dissector, bytes, label, stepTitle }]. */
  function pcapPackets(upToIndex) {
    const list = [];
    for (let i = 0; i <= upToIndex && i < STEPS.length; i++) {
      const st = STEPS[i];
      (st.msg.pdus || []).forEach((d, j) => {
        list.push({ timeSec: i * STEP_MS / 1000 + j * 0.2, dissector: d.dissector,
          bytes: hexToBytes(d.hex), label: d.label, stepTitle: st.title });
      });
    }
    return list;
  }

  function tracePcap(upToIndex) {
    const out = [];
    const u16be = (n) => [(n >>> 8) & 255, n & 255];
    const u16le = (n) => [n & 255, (n >>> 8) & 255];
    const u32le = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

    // Global header: magic, version 2.4, timezone 0, sigfigs 0, snaplen, link type 252.
    out.push(...u32le(0xa1b2c3d4), ...u16le(2), ...u16le(4), ...u32le(0), ...u32le(0),
      ...u32le(65535), ...u32le(252));

    pcapPackets(upToIndex).forEach((pkt) => {
      // Exported-PDU tag 12 = dissector name (value zero-padded to 4 bytes),
      // then the end-of-options tag (type 0, length 0), then the message bytes.
      const name = Array.from(pkt.dissector).map((c) => c.charCodeAt(0));
      const padded = name.concat(new Array((4 - name.length % 4) % 4).fill(0));
      const data = [...u16be(12), ...u16be(padded.length), ...padded, 0, 0, 0, 0, ...pkt.bytes];
      const sec = PCAP_BASE_SEC + Math.floor(pkt.timeSec);
      const usec = Math.round((pkt.timeSec % 1) * 1e6);
      out.push(...u32le(sec), ...u32le(usec), ...u32le(data.length), ...u32le(data.length), ...data);
    });
    return new Uint8Array(out);
  }

  return {
    STEPS: STEPS,
    pcapPackets: pcapPackets,
    tracePcap: tracePcap,
    trace: trace,
    traceCsv: traceCsv,
    securityPercent: securityPercent,
    reset: reset,
    next: next,
    prev: prev,
    runFull: runFull,
    stopAuto: stopAuto,
    stepResults: stepResults
  };
})();
