/* =========================================================================
   radio.js — the simplified educational radio model (Radio Lab).

   This is NOT the full 3GPP cell-selection procedure. It is a teaching model
   that shows the one idea that makes luring possible: a weaker transmitter
   that is CLOSE can be received more strongly than a powerful one FAR away.

   Formulas (from idea.md section 7):
     Path loss   PL   = 43.3 + 10 * n * log10(distance in metres)
                 (log-distance model; n = path-loss exponent of the
                  environment: 2.0 open area, 2.7 suburban, 3.0 urban
                  (default, = the original 30*log10), 3.5 dense urban)
     Signal      RSRP = tower power (dBm) - PL
     Serving     Rs   = RSRP_serving   + Qhyst
     Neighbour   Rn   = RSRP_neighbour - Qoffset
     The neighbour (fake) cell wins when Rn > Rs and its signal is usable,
     sustained for the reselection time.
   ========================================================================= */

const Radio = (function () {

  /* Radio environments for the log-distance path-loss model.
     n is the path-loss exponent: how fast the signal fades with distance. */
  const ENVIRONMENTS = {
    open:     { label: "Open area",   n: 2.0 },
    suburban: { label: "Suburban",    n: 2.7 },
    urban:    { label: "Urban",       n: 3.0 },
    dense:    { label: "Dense urban", n: 3.5 }
  };
  const PL0 = 43.3;   // reference loss (dB) at 1 m used by this teaching model

  /* The exponent currently selected in the shared state (default urban, 3.0). */
  function currentN() {
    const env = ENVIRONMENTS[Sim.get().config.environment];
    return env ? env.n : 3.0;
  }

  /* Path loss for a distance in metres. Distances below 1 m are treated as
     1 m so log10 stays finite (handles zero / invalid input safely).
     n is optional; it defaults to the selected environment. */
  function pathLoss(distanceM, n) {
    const d = Math.max(1, distanceM);
    const exp = typeof n === "number" ? n : currentN();
    return round(PL0 + 10 * exp * Math.log10(d), 1);
  }

  /* Received signal strength in dBm. */
  function rsrp(powerDbm, distanceM, n) {
    return round(powerDbm - pathLoss(distanceM, n), 1);
  }

  /* Takeover distance: the farthest the fake tower can be and still win.
     Fake wins when  Pf - PL(d) - Qoffset > RSRP_legit + Qhyst,
     i.e. PL(d) < Pf - Qoffset - RSRP_legit - Qhyst. Solving the log-distance
     formula for d gives d* = 10^((Pf - Qoffset - RSRP_legit - Qhyst - PL0) / (10 n)).
     The fake signal must also stay above the usable threshold, which caps d
     at the distance where RSRP_fake = minThreshold. Returns metres (1 dp). */
  function takeoverDistance(fakePowerDbm, opts) {
    const s = Sim.get();
    const o = opts || {};
    const n = typeof o.n === "number" ? o.n : currentN();
    const cfg = s.config;
    const legit = s.towers.legitimate;
    const rsrpLegit = typeof o.rsrpLegit === "number"
      ? o.rsrpLegit : rsrp(legit.power, legit.distance, n);
    const maxPL = fakePowerDbm - cfg.qoffset - rsrpLegit - cfg.qhyst;
    const dRank = Math.pow(10, (maxPL - PL0) / (10 * n));
    const dUsable = Math.pow(10, (fakePowerDbm - cfg.minThreshold - PL0) / (10 * n));
    return round(Math.min(dRank, dUsable), 1);
  }

  /* Rows for the "how close must the fake tower be?" table. */
  function takeoverTable() {
    return [-20, -10, -5, 0, 10, 20].map(function (p) {
      return { power: p, distance: takeoverDistance(p) };
    });
  }

  function setEnvironment(key) {
    if (!ENVIRONMENTS[key]) return;
    Sim.get().config.environment = key;
    Sim.logEvent("Radio environment set to " + ENVIRONMENTS[key].label +
      " (n = " + ENVIRONMENTS[key].n + ").");
    recompute();
  }

  /* Recompute every signal value from the current towers, decide the winner,
     and update the shared state. Called on Start and whenever a slider moves. */
  function recompute() {
    const s = Sim.get();
    const cfg = s.config;
    const legit = s.towers.legitimate;
    const fake = s.towers.fake;

    const plLegit = pathLoss(legit.distance);
    const plFake = pathLoss(fake.distance);
    const rsrpLegit = rsrp(legit.power, legit.distance);
    const rsrpFake = rsrp(fake.power, fake.distance);

    // Legitimate cell is the current serving cell; fake is the neighbour.
    const Rs = round(rsrpLegit + cfg.qhyst, 1);
    const Rn = round(rsrpFake - cfg.qoffset, 1);

    // A cell is only usable if its signal is above the minimum threshold.
    const fakeUsable = rsrpFake > cfg.minThreshold;
    const fakeWins = Rn > Rs && fakeUsable;

    s.radio = {
      plLegit: plLegit,
      plFake: plFake,
      rsrpLegit: rsrpLegit,
      rsrpFake: rsrpFake,
      Rs: Rs,
      Rn: Rn,
      winner: fakeWins ? "fake" : "legitimate",
      fakeUsable: fakeUsable
    };

    commitServingCell(fakeWins ? "fake" : "legitimate");
    Sim.notify();
  }

  /* Reselection timing: the phone only switches after the winner has held for
     Treselection. We model this with a short timer so the switch is not
     instantaneous. A token guards against overlapping timers. */
  let pendingToken = 0;

  function commitServingCell(winner) {
    const s = Sim.get();

    // Already on the winning cell: nothing to do.
    if (s.ue.servingCell === winner) {
      s.radio.reselecting = false;
      return;
    }

    // Winner differs from the serving cell: start a reselection timer.
    s.radio.reselecting = true;
    const myToken = ++pendingToken;

    setTimeout(function () {
      // If another recompute happened meanwhile, this timer is stale.
      if (myToken !== pendingToken) return;
      const st = Sim.get();
      // Re-check the winner is still the same before committing.
      if (st.radio.winner !== winner) return;

      st.ue.servingCell = winner;
      st.radio.reselecting = false;
      if (winner === "fake") {
        Sim.logEvent("Serving tower changed to the FAKE cell (Rn > Rs).");
      } else {
        Sim.logEvent("Serving tower returned to the legitimate cell.");
      }
      Sim.notify();
    }, s.config.treselection);
  }

  /* --- Control setters used by the sliders. Each recomputes afterwards. --- */
  function setFakePower(v)    { Sim.get().towers.fake.power = Number(v); recompute(); }
  function setFakeDistance(v) { Sim.get().towers.fake.distance = Number(v); recompute(); }
  function setLegitDistance(v){ Sim.get().towers.legitimate.distance = Number(v); recompute(); }

  /* Restore the documented default example (fake tower wins at 30 m). */
  function loadExample() {
    const s = Sim.get();
    s.towers.legitimate.power = 18;
    s.towers.legitimate.distance = 250;
    s.towers.fake.power = -5;
    s.towers.fake.distance = 30;
    Sim.logEvent("Loaded default example (legit 18 dBm/250 m, fake -5 dBm/30 m).");
    recompute();
  }

  /* Data for the graph: fake-tower RSRP as its distance changes, so the
     viewer can see the takeover point where the fake cell starts winning. */
  function graphData() {
    const s = Sim.get();
    const points = [];
    for (let d = 5; d <= 300; d += 5) {
      points.push({ distance: d, rsrp: rsrp(s.towers.fake.power, d) });
    }
    return points;
  }

  return {
    ENVIRONMENTS: ENVIRONMENTS,
    currentN: currentN,
    pathLoss: pathLoss,
    rsrp: rsrp,
    takeoverDistance: takeoverDistance,
    takeoverTable: takeoverTable,
    setEnvironment: setEnvironment,
    recompute: recompute,
    setFakePower: setFakePower,
    setFakeDistance: setFakeDistance,
    setLegitDistance: setLegitDistance,
    loadExample: loadExample,
    graphData: graphData
  };
})();
