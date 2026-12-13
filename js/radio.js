/* =========================================================================
   radio.js — the simplified educational radio model (Radio Lab).

   This is NOT the full 3GPP cell-selection procedure. It is a teaching model
   that shows the one idea that makes luring possible: a weaker transmitter
   that is CLOSE can be received more strongly than a powerful one FAR away.

   Formulas (from idea.md section 7):
     Path loss   PL   = 43.3 + 30 * log10(distance in metres)
     Signal      RSRP = tower power (dBm) - PL
     Serving     Rs   = RSRP_serving   + Qhyst
     Neighbour   Rn   = RSRP_neighbour - Qoffset
     The neighbour (fake) cell wins when Rn > Rs and its signal is usable,
     sustained for the reselection time.
   ========================================================================= */

const Radio = (function () {

  /* Path loss for a distance in metres. Distances below 1 m are treated as
     1 m so log10 stays finite (handles zero / invalid input safely). */
  function pathLoss(distanceM) {
    const d = Math.max(1, distanceM);
    return round(43.3 + 30 * Math.log10(d), 1);
  }

  /* Received signal strength in dBm. */
  function rsrp(powerDbm, distanceM) {
    return round(powerDbm - pathLoss(distanceM), 1);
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
    pathLoss: pathLoss,
    rsrp: rsrp,
    recompute: recompute,
    setFakePower: setFakePower,
    setFakeDistance: setFakeDistance,
    setLegitDistance: setLegitDistance,
    loadExample: loadExample,
    graphData: graphData
  };
})();
