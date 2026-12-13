/* =========================================================================
   identity.js — the three identity scenarios (Identity Lab).

   Builds the step-by-step message flow for each scenario and records what the
   simulated attacker (the fake tower) can see. The real cryptography lives in
   suci.js; this file is about the protocol story.
   ========================================================================= */

const Identity = (function () {

  const IMSI = "001010123456789";   // invented, test PLMN 001/01

  /* Return the message list for a scenario. Each message carries the fields
     the message viewer displays. */
  function messagesFor(scenario) {
    if (scenario === "4g") {
      return [
        { from: "Fake tower", to: "Phone", name: "Identity Request", type: "Unprotected",
          content: "Identity type = IMSI", visible: "—",
          note: "Sent before authentication. The phone cannot verify the sender." },
        { from: "Phone", to: "Fake tower", name: "Identity Response", type: "Unprotected",
          content: "IMSI = " + IMSI, visible: IMSI,
          note: "4G can send the IMSI in clear, so the attacker reads it." }
      ];
    }
    if (scenario === "5g") {
      return [
        { from: "Fake tower", to: "Phone", name: "Identity Request", type: "Unprotected",
          content: "Identity type = SUCI", visible: "—",
          note: "The phone will answer with a concealed identity." },
        { from: "Phone", to: "Fake tower", name: "Identity Response", type: "Concealed",
          content: "SUCI (encrypted) — use the SUCI panel below to generate it", visible: "SUCI only",
          note: "Only the home network can reverse the SUCI. The attacker sees ciphertext." }
      ];
    }
    // 5g-null
    return [
      { from: "Fake tower", to: "Phone", name: "Identity Request", type: "Unprotected",
        content: "Identity type = SUCI", visible: "—",
        note: "The phone will answer, but with the null scheme." },
      { from: "Phone", to: "Fake tower", name: "Identity Response", type: "Null scheme",
        content: "SUCI (null) = 00101-" + IMSI.slice(5), visible: IMSI,
        note: "Null scheme does not conceal the SUPI, so the permanent ID leaks." }
    ];
  }

  /* What the attacker ends up with once the flow is complete. */
  function attackerResult(scenario) {
    if (scenario === "4g") return { text: "IMSI captured in clear: " + IMSI, cls: "v-bad" };
    if (scenario === "5g") return { text: "Only an encrypted SUCI captured. The permanent identity stays protected.", cls: "v-good" };
    return { text: "SUPI captured in clear (null scheme): " + IMSI, cls: "v-bad" };
  }

  function setScenario(name) {
    const s = Sim.get();
    s.identity.scenario = name;
    s.identity.step = 0;
    s.identity.messages = messagesFor(name);
    const label = name === "4g" ? "4G IMSI" : name === "5g" ? "5G protected SUCI" : "5G null scheme";
    Sim.logEvent("Identity scenario selected: " + label + ".");
    Sim.notify();
  }

  function next() {
    const s = Sim.get();
    if (!s.identity.messages) return;
    if (s.identity.step < s.identity.messages.length - 1) {
      s.identity.step++;
      // mark identity exposed when the revealing message is shown
      const msg = s.identity.messages[s.identity.step];
      if (msg.visible && msg.visible !== "—" && msg.visible !== "SUCI only") {
        s.identity.exposed = true;
      }
      Sim.logEvent("Identity message: " + msg.name + ".");
      Sim.notify();
    }
  }

  function prev() {
    const s = Sim.get();
    if (s.identity.step > 0) { s.identity.step--; Sim.notify(); }
  }

  return {
    IMSI: IMSI,
    messagesFor: messagesFor,
    attackerResult: attackerResult,
    setScenario: setScenario,
    next: next,
    prev: prev
  };
})();
