/* =========================================================================
   walkthrough.js — the animated, narrated story (Walkthrough view).

   Press play and watch the attack flow across a network diagram: lure →
   capture → downgrade → defence. Each stage narrates what happens, the attack
   that enables it, and the defence that stops it. It updates the shared state,
   so the status panel and event log move with the story.
   ========================================================================= */

const Walk = (function () {

  /* Each stage: what lines light up, which tower is serving, the network and
     security it leads to, and the three lines of narration. */
  const STAGES = [
    { key: "normal", title: "Normal", net: "5G", sec: "High", serving: "legitimate", exposed: false,
      lines: ["p-legit1", "p-legit2"],
      anim: [{ path: "p-legit1", dir: "fwd", label: "encrypted traffic", cls: "legit" },
             { path: "p-legit2", dir: "fwd", label: "to home network", cls: "legit" }],
      narr: "Normally the phone connects to the real tower and the 5G core. Traffic is authenticated and protected.",
      attack: "",
      defense: "5G mutual authentication (AKA) and SUCI protect the subscriber." },

    { key: "lure", title: "1 · Lure", net: "5G", sec: "High", serving: "fake", exposed: false,
      lines: ["p-attack"],
      anim: [{ path: "p-attack", dir: "fwd", label: "stronger signal", cls: "attack" }],
      narr: "A fake tower copies the operator's identity and transmits a stronger signal. The phone reselects to it.",
      attack: "The phone cannot verify broadcasts, so it simply trusts the strongest cell.",
      defense: "No setting stops the lure — broadcasts are unsigned. Detection only." },

    { key: "capture", title: "2 · Capture", net: "5G", sec: "High", serving: "fake", exposed: false,
      lines: ["p-attack"],
      anim: [{ path: "p-attack", dir: "fwd", label: "Identity Request", cls: "attack" },
             { path: "p-attack", dir: "rev", label: "SUCI (encrypted)", cls: "safe" }],
      narr: "The fake tower asks for the identity before authentication. In 5G the phone replies with an encrypted SUCI.",
      attack: "In 4G, or with the 5G null scheme, the permanent identity would leak in clear.",
      defense: "SUCI conceals the identity — only the home network can read it." },

    { key: "down4g", title: "3 · 5G → 4G", net: "4G", sec: "Medium", serving: "fake", exposed: false,
      lines: ["p-attack"],
      anim: [{ path: "p-attack", dir: "fwd", label: "Reject #27", cls: "attack" }],
      narr: "The fake tower sends an unprotected Registration Reject (cause #27). The phone disables 5G and moves to 4G.",
      attack: "Reject messages sent before security setup are not integrity protected.",
      defense: "5G-only mode blocks this fallback (at the cost of coverage)." },

    { key: "imsi4g", title: "4 · IMSI leak", net: "4G", sec: "Medium", serving: "fake", exposed: true,
      lines: ["p-attack"],
      anim: [{ path: "p-attack", dir: "fwd", label: "Identity Request", cls: "attack" },
             { path: "p-attack", dir: "rev", label: "IMSI in clear", cls: "leak" }],
      narr: "On 4G there is no SUCI. The fake tower requests the identity and the phone answers with its IMSI in clear.",
      attack: "The permanent identity is now captured.",
      defense: "SUCI cannot help here — 4G has no SUCI." },

    { key: "down2g", title: "5 · 4G → 2G", net: "2G", sec: "Low", serving: "fake", exposed: true,
      lines: ["p-attack"],
      anim: [{ path: "p-attack", dir: "fwd", label: "Reject #42", cls: "attack" }],
      narr: "Another unprotected reject (cause #42) pushes the phone down to 2G.",
      attack: "2G does not authenticate the network at all.",
      defense: "Disabling 2G blocks this final step." },

    { key: "noenc", title: "6 · No encryption", net: "2G", sec: "None", serving: "fake", exposed: true,
      lines: ["p-attack", "p-exfil"],
      anim: [{ path: "p-attack", dir: "fwd", label: "A5/0 — no encryption", cls: "attack" },
             { path: "p-exfil", dir: "fwd", label: "calls & SMS", cls: "leak" }],
      narr: "The fake 2G tower selects A5/0 — no encryption. The attacker can now read calls and messages.",
      attack: "The device is fully exposed.",
      defense: "Refusing unencrypted connections blocks A5/0." },

    { key: "defended", title: "Defended", net: "5G", sec: "High", serving: "legitimate", exposed: false,
      lines: ["p-legit1", "p-legit2"],
      anim: [{ path: "p-legit1", dir: "fwd", label: "protected traffic", cls: "legit" },
             { path: "p-legit2", dir: "fwd", label: "to home network", cls: "legit" }],
      narr: "With defences on — SUCI, 2G disabled, 5G-only and reject-null-cipher — the identity stays hidden and the downgrades are blocked.",
      attack: "The lure can still happen, but the damage is contained.",
      defense: "Network detection flags the rogue cell for the operator." }
  ];

  let timer = null;

  function apply(i) {
    const s = Sim.get();
    const stage = STAGES[i];
    s.walk.index = i;
    s.ue.networkGeneration = stage.net;
    s.ue.servingCell = stage.serving;
    s.security.level = stage.sec;
    s.identity.exposed = stage.exposed;
    s.attack.stage = stage.key.toUpperCase();
    Sim.logEvent("Walkthrough: " + stage.title + ".");
    Sim.notify();
  }

  function next() {
    const s = Sim.get();
    if (s.walk.index < STAGES.length - 1) apply(s.walk.index + 1);
    else pause();   // stop auto-play at the end
  }

  function prev() {
    const s = Sim.get();
    if (s.walk.index > 0) apply(s.walk.index - 1);
  }

  function goTo(i) {
    if (i >= 0 && i < STAGES.length) apply(i);
  }

  function reset() {
    pause();
    apply(0);
  }

  function play() {
    const s = Sim.get();
    if (s.walk.index >= STAGES.length - 1) apply(0);  // restart if at the end
    s.walk.playing = true;
    timer = setInterval(next, 2800);
    Sim.notify();
  }

  function pause() {
    Sim.get().walk.playing = false;
    if (timer) { clearInterval(timer); timer = null; }
    Sim.notify();
  }

  function togglePlay() {
    if (Sim.get().walk.playing) pause(); else play();
  }

  return { STAGES: STAGES, next: next, prev: prev, goTo: goTo, reset: reset, togglePlay: togglePlay, pause: pause };
})();
