/* =========================================================================
   defence.js — the four defence switches, the rerun, and the comparison matrix
   (Defence Lab). Reuses the Attack engine so defences affect real logic, not
   fixed messages.
   ========================================================================= */

const Defence = (function () {

  /* Flip a defence switch — and immediately recompute the outcome and the
     detector, so the matrix, security level and detector all update at once
     (nothing waits for a separate button). */
  function toggle(name, on) {
    const s = Sim.get();
    s.defences[name] = !!on;
    Sim.logEvent("Defence " + (on ? "enabled" : "disabled") + ": " + label(name) + ".");
    applyAndDetect();
  }

  function label(name) {
    return {
      suciProtection: "Use SUCI protection",
      disable2G: "Disable 2G",
      fiveGOnly: "5G-only mode",
      rejectUnencrypted: "Reject unencrypted connections"
    }[name] || name;
  }

  /* Apply the current defences to the simulated outcome, then run the detector.
     Shared by toggle() and the Rerun button. */
  function applyAndDetect() {
    const s = Sim.get();
    const results = Attack.stepResults(s.defences);

    // Walk the computed results to set the final observable state.
    s.ue.networkGeneration = "5G";
    s.ue.servingCell = "fake";
    s.security.level = "High";
    s.identity.exposed = false;

    results.forEach((res) => {
      if (res.status === "succeeded") {
        s.ue.networkGeneration = res.step.network;
        s.security.level = res.step.security;
        if (res.step.key === "imsi4g") s.identity.exposed = true;
      }
      // "blocked", "protected" and "not-reached" do not advance the state.
    });

    s.attack.completed = true;
    Detector.run();   // Detector.run calls notify()
  }

  /* The Rerun button: same computation, with a log line. */
  function rerun() {
    Sim.logEvent("Reran the attack with the current defences.");
    applyAndDetect();
  }

  /* Build the attack-versus-defence comparison matrix.
     Vulnerable column = no defences; Protected column = current defences. */
  function matrix() {
    const vuln = statusByKey(Attack.stepResults({}));
    const prot = statusByKey(Attack.stepResults(Sim.get().defences));

    const rows = [
      { label: "Radio-level lure", key: "start" },
      { label: "5G identity exposure", key: "identity5g" },
      { label: "4G identity exposure", key: "imsi4g" },
      { label: "2G downgrade", key: "to2g" },
      { label: "No-encryption state", key: "a50" }
    ];

    return rows.map((row) => ({
      label: row.label,
      vulnerable: display(row.key, vuln[row.key], "vuln"),
      protected: display(row.key, prot[row.key], "prot")
    }));
  }

  function statusByKey(results) {
    const map = {};
    results.forEach((res) => { map[res.step.key] = res.status; });
    return map;
  }

  /* Turn an internal status into the words shown in the matrix.
     col = "vuln" (no defences) or "prot" (with the user's defences). */
  function display(key, status, col) {
    // The radio lure cannot be blocked by any switch (unsigned broadcasts).
    if (key === "start") {
      return col === "prot"
        ? { text: "Still works", cls: "c-warn" }
        : { text: "Attack works", cls: "c-bad" };
    }
    if (status === "succeeded")   return { text: "Attack works", cls: "c-bad" };
    if (status === "protected")   return { text: "Blocked by SUCI", cls: "c-good" };
    if (status === "blocked")     return { text: "Blocked", cls: "c-good" };
    if (status === "not-reached") return { text: "Stopped earlier", cls: "c-good" };
    return { text: "—", cls: "c-neutral" };
  }

  /* One-line summary under the matrix, in plain words. */
  function note() {
    const d = Sim.get().defences;
    const on = Object.keys(d).filter((k) => d[k]);
    if (on.length === 0) {
      return "No defences on yet — both columns match. Turn on a switch above to see steps get blocked.";
    }
    return "With your defences, the downgrade chain is cut short — but the first radio lure still works, because tower broadcasts are not signed. Detection is the only answer to the lure.";
  }

  return { toggle: toggle, rerun: rerun, matrix: matrix, label: label, note: note };
})();
