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
      msg: { from: "Phone", to: "Fake 5G tower", name: "Registration Request", cause: "", content: "SUCI (protected)" },
      result: "The phone is camped on the fake 5G cell. Identity is protected by SUCI.",
      blockedBy: null },

    { key: "identity5g", title: "Identity exposure attempt (5G)", network: "5G", security: "High",
      msg: { from: "Fake 5G tower", to: "Phone", name: "Identity Request", cause: "", content: "SUCI concealed" },
      result: "With SUCI, only the concealed identity is visible. With the null scheme, the SUPI would leak.",
      blockedBy: null },

    { key: "to4g", title: "5G → 4G downgrade", network: "4G", security: "Medium",
      msg: { from: "Fake 5G tower", to: "Phone", name: "Registration Reject", cause: "#27 (N1 mode not allowed)", content: "Unprotected" },
      result: "The phone disables 5G and searches for 4G. (In the referenced study, cause #27 moved all 7 tested phones.)",
      blockedBy: "fiveGOnly" },

    { key: "imsi4g", title: "4G identity request", network: "4G", security: "Medium",
      msg: { from: "Fake 4G tower", to: "Phone", name: "Identity Request / Response", cause: "", content: "IMSI in clear" },
      result: "The IMSI is captured. SUCI does not help here, because 4G has no SUCI.",
      blockedBy: null },

    { key: "to2g", title: "4G → 2G downgrade", network: "2G", security: "Low",
      msg: { from: "Fake 4G tower", to: "Phone", name: "Tracking Area Update Reject", cause: "#42 (severe network failure)", content: "Unprotected" },
      result: "The phone falls back to 2G. (Cause #42 moved all 7 tested phones in the study.)",
      blockedBy: "disable2G" },

    { key: "a50", title: "2G without ciphering", network: "2G", security: "None",
      msg: { from: "Fake 2G tower", to: "Phone", name: "Cipher Mode Command", cause: "", content: "A5/0 (no encryption)" },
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

  return {
    STEPS: STEPS,
    securityPercent: securityPercent,
    reset: reset,
    next: next,
    prev: prev,
    runFull: runFull,
    stopAuto: stopAuto,
    stepResults: stepResults
  };
})();
