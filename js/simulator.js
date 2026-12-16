/* =========================================================================
   simulator.js — the SINGLE SOURCE OF TRUTH for the whole application.

   Every lab reads from and writes to this one shared state through the `Sim`
   object. No lab keeps its own copy of the state. When the state changes,
   `Sim` notifies listeners (the UI) so the screen redraws from the state.
   ========================================================================= */

const Sim = (function () {

  /* ---- The shared simulation state. ----
     This object is the only place the "current situation" lives.
     Later stages add fields (SUCI value, detector details, etc.);
     the structure follows idea.md section 12. */
  const state = {
    ue: {
      id: "UE-001",
      position: { x: 300, y: 260 },   // used by Radio Lab in Stage 2
      networkGeneration: "5G",        // 5G | 4G | 2G
      servingCell: "legitimate"       // legitimate | fake | none
    },

    towers: {
      legitimate: { power: 18, distance: 250 },
      // Fake tower starts FAR away, so the phone begins safely on the
      // legitimate cell. The user drags it closer to trigger the takeover.
      // "Load default example" sets it to 30 m (the documented case).
      fake:       { power: -5, distance: 200 }
    },

    /* Radio model settings (Radio Lab) and the latest computed results. */
    config: {
      qhyst: 2,            // dB bonus for staying on the current cell
      qoffset: 0,          // dB offset applied to the neighbour
      minThreshold: -110,  // dBm: a cell below this is not usable
      treselection: 1000,  // ms the winner must hold before the phone switches
      environment: "urban" // path-loss exponent: open | suburban | urban | dense
    },
    radio: {
      plLegit: 0, plFake: 0, rsrpLegit: 0, rsrpFake: 0,
      Rs: 0, Rn: 0, winner: "legitimate", fakeUsable: true, reselecting: false
    },

    identity: {
      imsi: "001010123456789",        // invented, test PLMN 001/01
      supi: "001010123456789",
      suci: null,
      protectionEnabled: true,        // true = SUCI used, false = null scheme
      exposed: false,                 // has the permanent ID been revealed?
      scenario: "4g",                 // 4g | 5g | 5g-null  (Identity Lab)
      step: 0,                        // current message index
      messages: []                    // the message flow for the scenario
    },

    defences: {
      suciProtection: false,
      disable2G: false,
      fiveGOnly: false,
      rejectUnencrypted: false
    },

    attack: {
      stage: "INITIALIZED",           // finite-state-machine state (Stage 4)
      stepIndex: -1,                  // position in the downgrade walkthrough
      completed: false,
      playing: false                  // true while "Run full scenario" animates
    },

    walk: {
      index: 0,                       // current stage of the animated walkthrough
      playing: false
    },

    security: {
      level: "High"                   // High | Medium | Low | None
    },

    /* Cells the operator knows about. A serving cell outside this list is
       "unknown" to the detector — which is true of a fake tower AND of a
       genuine new small cell (the deliberate false-alarm case). */
    network: {
      knownCells: ["legitimate"]
    },

    events: [],                       // the event log
    detection: {
      score: 0,
      classification: "Safe",
      indicators: [],
      suggestions: []
    }
  };

  /* ---- Listeners: the UI subscribes so it can redraw on any change. ---- */
  const listeners = [];

  function onChange(fn) {
    listeners.push(fn);
  }

  function notify() {
    listeners.forEach((fn) => fn(state));
  }

  /* ---- Event log. Every meaningful action is recorded here, with a time.
     The log is generated from real events, never hardcoded. ---- */
  function logEvent(message) {
    state.events.push({ time: nowTime(), message: message });
  }

  /* ---- Lifecycle ---- */

  /* Start a fresh scenario: a legitimate 5G connection, nothing attacked yet.
     Called by the "Start Simulation" button on the Home page. */
  function init() {
    state.ue.networkGeneration = "5G";
    state.ue.servingCell = "legitimate";
    state.identity.suci = null;
    state.identity.exposed = false;
    state.attack.stage = "INITIALIZED";
    state.attack.completed = false;
    state.security.level = "High";
    state.detection.score = 0;
    state.detection.classification = "Safe";
    logEvent("Simulation initialised — legitimate 5G connection.");
    notify();
  }

  /* Reset everything, including defences and the event log. */
  function reset() {
    state.ue.networkGeneration = "5G";
    state.ue.servingCell = "legitimate";
    state.identity.suci = null;
    state.identity.exposed = false;
    state.defences.suciProtection = false;
    state.defences.disable2G = false;
    state.defences.fiveGOnly = false;
    state.defences.rejectUnencrypted = false;
    state.attack.stage = "INITIALIZED";
    state.attack.completed = false;
    state.security.level = "High";
    state.events = [];
    state.detection.score = 0;
    state.detection.classification = "Safe";
    logEvent("Simulation reset.");
    notify();
  }

  /* Read-only access to the state for the UI and the labs. */
  function get() {
    return state;
  }

  /* Public interface. Later stages add more methods here (moveUE,
     runDowngradeStep, applyDefence, scoreDetection, …). */
  return {
    get: get,
    onChange: onChange,
    notify: notify,
    logEvent: logEvent,
    init: init,
    reset: reset
  };
})();
