/* =========================================================================
   detector.js — event-based rogue-tower detector.

   IMPORTANT: this detector reasons only from OBSERVABLE conditions — the cell
   the phone is on versus a list of known cells, the measured signals, whether
   an identity was answered without authentication, whether the generation was
   downgraded, and whether encryption is off. It never reads a hidden "is this
   tower fake?" flag. That is why a genuine new small cell (unknown + strong
   signal, but no downgrade or exposure) scores 45 — "Suspicious", not "Fake".

   The weights below are our own educational heuristic, NOT an official 3GPP
   threshold or a validated detection algorithm.
   ========================================================================= */

const Detector = (function () {

  /* Analyse a state object and return a score, classification and reasons.
     Takes the state so it can also be run on test states (Stage 7). */
  function analyze(state) {
    const indicators = [];

    // 1. Unknown tower: the serving cell is not in the operator's known list.
    //    (A genuine new small cell is also unknown — hence a possible false alarm.)
    const known = state.network && state.network.knownCells ? state.network.knownCells : ["legitimate"];
    if (known.indexOf(state.ue.servingCell) === -1) {
      indicators.push({ name: "Unknown tower", points: 30,
        why: "The phone is on a cell that is not in the known-cell list." });
    }

    // 2. Sudden strong signal: a neighbour is suddenly much stronger than the
    //    serving cell (observed via signal measurement).
    const r = state.radio || {};
    if (typeof r.rsrpFake === "number" && typeof r.rsrpLegit === "number" &&
        (r.rsrpFake - r.rsrpLegit) >= 3) {
      indicators.push({ name: "Sudden strong signal", points: 15,
        why: "A nearby cell appeared much stronger than the serving cell." });
    }

    // 3. Identity requested without authentication (AKA never completed).
    if (state.identity.exposed) {
      indicators.push({ name: "Identity answered without AKA", points: 25,
        why: "An identity was given before any mutual authentication." });
    }

    // 4. Reject forcing an older network generation.
    if (state.ue.networkGeneration !== "5G") {
      indicators.push({ name: "Reject forced an older network", points: 20,
        why: "The device was moved from 5G to " + state.ue.networkGeneration + "." });
    }

    // 5. No encryption selected.
    if (state.security.level === "None") {
      indicators.push({ name: "No encryption selected", points: 10,
        why: "The link selected A5/0 (no ciphering)." });
    }

    // Total, capped at 100.
    let score = 0;
    indicators.forEach((i) => (score += i.points));
    score = clamp(score, 0, 100);

    const classification = score >= 60 ? "Likely Fake" : score >= 30 ? "Suspicious" : "Safe";

    // Suggested defensive actions based on what triggered.
    const suggestions = [];
    if (indicators.some((i) => i.name === "Identity answered without AKA")) suggestions.push("Use SUCI so the identity is not exposed.");
    if (indicators.some((i) => i.name === "Reject forced an older network")) suggestions.push("Enable 5G-only mode or disable 2G to resist downgrade.");
    if (indicators.some((i) => i.name === "No encryption selected")) suggestions.push("Reject unencrypted (A5/0) connections.");
    if (indicators.some((i) => i.name === "Unknown tower")) suggestions.push("Detection only — no setting stops the initial lure.");

    return {
      score: score,
      classification: classification,
      indicators: indicators,
      suggestions: suggestions
    };
  }

  /* Run the detector on the live shared state and store the result. */
  function run() {
    const s = Sim.get();
    const result = analyze(s);
    s.detection.score = result.score;
    s.detection.classification = result.classification;
    s.detection.indicators = result.indicators;
    s.detection.suggestions = result.suggestions;
    Sim.logEvent("Detector ran: " + result.classification + " (" + result.score + "/100).");
    Sim.notify();
  }

  return { analyze: analyze, run: run };
})();
