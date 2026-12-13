# Rogue Base Station Simulator

Demonstrating identity exposure, network downgrade attacks and defensive
mechanisms in cellular networks — a safe, software-only simulation.

> **Simulation only.** Nothing is transmitted. All identities are invented and
> use the test network 001/01. This is an educational tool, not a real cellular
> interception or network-testing tool.

## How to run

1. Open `index.html` in Google Chrome or Microsoft Edge (double-click it).
2. No installation, server or internet connection is needed.

The app runs entirely offline from the local file.

## How to run the tests

Open `tests.html` in the same browser. The test suite runs automatically and
shows how many checks passed. All 27 checks should pass, including the real
cryptography round-trip.

## What it shows

The app is one connected story across five views, sharing one simulation state.

| View | Demonstrates |
|---|---|
| **Walkthrough** | The whole attack as an animated, narrated story (lure → capture → downgrade → defence), with labelled packets moving across the network diagram |
| **Radio Lab** | Lure — drag the fake tower closer and watch a weaker, nearer cell win the signal comparison |
| **Identity Lab** | Capture — 4G exposes the IMSI, 5G conceals it with SUCI, the null scheme leaks it; plus a real three-step SUCI encrypt → tamper → decrypt demo |
| **Downgrade Lab** | Downgrade — an animated 5G → 4G → 2G chain with a falling security meter |
| **Defence Lab** | Defend — four switches, an animated replay, a "what each defence stops" matrix and a rogue-tower detector |

## How it works

- **No framework or backend.** Plain HTML, CSS and JavaScript, with SVG for the
  diagrams and the Web Crypto API for encryption.
- **One shared state.** `js/simulator.js` is the single source of truth. Every
  view reads from it, and one `render()` function redraws the screen after any
  change, so the views never drift apart.
- **Real cryptography.** The Identity Lab performs genuine ECIES Profile A
  operations (X25519, a hand-coded X9.63 KDF, AES-128-CTR, HMAC-SHA-256). It is
  not Base64 or a fake. See the honest scope note in `js/suci.js`.

## File structure

```
index.html          the single-page app (five views)
tests.html          the test runner
tests.js            the test suite
css/style.css       the dark dashboard theme
js/
  utils.js          small helpers
  simulator.js      shared state (single source of truth)
  radio.js          path loss, RSRP, cell-ranking (Radio Lab)
  suci.js           real SUCI encryption (Identity Lab)
  identity.js       the three identity scenarios
  attack.js         the downgrade state machine (Downgrade Lab)
  defence.js        switches, replay, comparison matrix (Defence Lab)
  walkthrough.js    the animated narrated story (Walkthrough)
  detector.js       event-based rogue-tower detector
  ui.js             rendering and controls
```

Project documents: `idea.md` (build specification), `PRD.md` (requirements),
`SDLC.md` (development lifecycle).

## Honest limitations

- The radio model is a simplified educational model, not the full 3GPP cell
  selection and reselection procedure.
- The SUCI cryptography uses the correct algorithms but is **not** validated
  against the 3GPP TS 33.501 test vectors in this build, and generates a fresh
  home-network key each session.
- All downgrade messages and transitions are simulated. Real phone behaviour
  depends on device, network configuration and settings. A fake base station
  cannot bypass 5G authentication, because it does not hold the subscriber's key.
- The detector's scoring weights are our own educational heuristic, not an
  official 3GPP threshold or a validated detection algorithm.
