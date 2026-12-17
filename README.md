# Rogue Base Station Simulator

**Demonstrating identity exposure, network downgrade attacks and defences in
cellular networks, with a browser simulator and a real Open5GS 5G core.**

> **Safe and legal.** No radio signal is ever transmitted. The towers and phones
> are software (UERANSIM), all identities are invented test values on the test
> network **001/01**, and the project is for teaching only.

**Live demo:** https://pranav-chinchane.github.io/rogue-base-station-simulator/
**Tests:** https://pranav-chinchane.github.io/rogue-base-station-simulator/tests.html

---

## Contents

1. [What the project is](#1-what-the-project-is)
2. [The attack it demonstrates](#2-the-attack-it-demonstrates)
3. [Project architecture](#3-project-architecture)
4. [How to run: the web app](#4-how-to-run-the-web-app)
5. [How to run: the Open5GS backend](#5-how-to-run-the-open5gs-backend)
6. [Viewing the traffic in Wireshark](#6-viewing-the-traffic-in-wireshark)
7. [File structure](#7-file-structure)
8. [What is real and what is simulated](#8-what-is-real-and-what-is-simulated)
9. [Limitations](#9-limitations)

---

## 1. What the project is

A **rogue base station** (fake tower, IMSI catcher) pretends to be a real mobile
network tower. Phones connect to the strongest tower they hear, so an attacker
with a nearby fake tower can make a phone attach to it. From there the attacker
tries to:

- **capture the phone's permanent identity** (IMSI), and
- **downgrade the phone** to an older, weaker network (2G) where encryption can
  be switched off.

The project has two parts:

| Part | What it is | Needs |
|---|---|---|
| **Web app** (`index.html`) | An interactive, animated teaching tool with six views covering the full attack story and its defences | Only a browser |
| **Backend** (`backend/`) | A **real Open5GS 5G core** with a **rogue gNB (fake tower)** and a victim phone in UERANSIM, with captured Wireshark evidence | Docker |

The web app's **Live 5G Core** view shows the real data captured from the
backend, so the two parts are joined together.

## 2. The attack it demonstrates

The story has four stages, and each one has a view in the app:

1. **Lure.** The fake tower is closer, so its signal is stronger, and the phone
   picks it over the real tower (*Radio Lab*).
2. **Capture.** 4G sends the IMSI in clear. 5G hides it inside a **SUCI**
   (encrypted with ECIES), unless the operator uses the **null scheme**, in which
   case the IMSI leaks (*Identity Lab*, and for real in the backend).
3. **Downgrade.** The fake tower rejects 5G and 4G, pushing the phone to 2G,
   where it orders **A5/0** (no encryption) (*Downgrade Lab*).
4. **Defend.** SUCI protection, disabling 2G, mutual authentication and rogue
   tower detection, and what each one stops (*Defence Lab*).

## 3. Project architecture

```
                  ┌───────────────────────── Web app (browser only) ─────────────────────────┐
                  │  Walkthrough · Radio Lab · Identity Lab · Downgrade Lab · Defence Lab    │
                  │  Live 5G Core  ◄── reads js/live-data.js (snapshot of the real capture)  │
                  └──────────────────────────────────────────────────────────────────────────┘
                                                       ▲
                                                       │ captured data
┌──────────────────────────── Backend (Docker) ────────┴─────────────────────────────────────┐
│                                                                                             │
│   Victim UE (UERANSIM) ──radio link (simulated)──►  Rogue gNB "fake tower" (UERANSIM)       │
│                                                       │  forged cell ID, same PLMN 001/01   │
│                                                       ▼  N2 / NGAP over SCTP                 │
│                    Open5GS 5G core:  AMF · SMF · UPF · AUSF · UDM · UDR · NRF · MongoDB     │
│                                                       │                                     │
│                              tshark on the AMF ──► capture/attach.pcap ──► Wireshark        │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Open5GS** is the 5G **core network**: registration, authentication and the
  subscriber database. It is not the tower.
- **UERANSIM** simulates the **tower (gNB)** and the **phone (UE)** in software
  over the real NGAP / 5G-NAS protocols.
- The **fake tower** is a second gNB with a forged cell identity (`NCI 0x20`) but
  the same network code and tracking area as the real one, so the phone trusts it.

**Web app internals:** plain HTML, CSS and JavaScript with no framework or build
step. `js/simulator.js` holds one shared state; every view reads from it, and one
`render()` call redraws the screen after any change. The Identity Lab uses the
browser's Web Crypto API for genuine ECIES Profile A encryption (X25519, X9.63
KDF, AES-128-CTR, HMAC-SHA-256).

## 4. How to run: the web app

**Option A: online.** Open the live demo link above.

**Option B: locally (offline).**

1. Download the repo (`git clone https://github.com/Pranav-Chinchane/rogue-base-station-simulator.git`
   or *Code → Download ZIP*).
2. Double-click `index.html` to open it in Chrome or Edge.

No installation, server or internet connection is needed.

**Run the tests:** open `tests.html` in the same browser. All **42** checks
should pass, including a real encrypt and decrypt round trip.

### Using the app

| View | What to do |
|---|---|
| **Walkthrough** | Press play to watch the whole attack as an animated, narrated story |
| **Radio Lab** | Drag the fake tower closer and watch it win the signal comparison; change the radio environment to see the takeover distance |
| **Identity Lab** | Compare 4G, 5G SUCI and the null scheme; run the real SUCI encrypt → tamper → decrypt demo |
| **Downgrade Lab** | Press *Run full scenario* to see 5G → 4G → 2G with the security meter falling; export the signalling as CSV or `.pcap` |
| **Defence Lab** | Toggle the four defences and replay the attack to see what each one blocks; watch the rogue tower detector |
| **Live 5G Core** | See the real results from the Open5GS backend; toggle **null ↔ Profile A** to see the IMSI leak or stay hidden |

## 5. How to run: the Open5GS backend

The complete, tested step-by-step guide (with troubleshooting) is in
**[`backend/README.md`](backend/README.md)**. Short version:

**Prerequisites:** Docker Desktop (running), Git, Wireshark, about 5 GB of disk.
On Windows Git Bash, prefix commands that use container paths with
`MSYS_NO_PATHCONV=1`.

```bash
# 1. Get the Open5GS Docker stack (next to this repo), with LF line endings
git clone --depth 1 https://github.com/herlesupreeth/docker_open5gs
cd docker_open5gs
git config core.autocrlf false
find . -name '*.sh' -type f -exec sed -i 's/\r$//' {} +

# 2. Images: Open5GS core (prebuilt) and UERANSIM v3.2.7 (built once, ~10 min)
docker pull ghcr.io/herlesupreeth/docker_open5gs:master
docker tag  ghcr.io/herlesupreeth/docker_open5gs:master docker_open5gs
docker build -t docker_ueransim_v327 ../rogue-base-station-simulator/backend/ueransim-v327

# 3. Start the 5G core
docker compose -f sa-deploy.yaml up -d mongo nrf scp ausf udr udm pcf bsf nssf smf upf amf webui

# 4. Add the test subscriber (IMSI 001011234567895)
MSYS_NO_PATHCONV=1 docker exec amf /open5gs/misc/db/open5gs-dbctl \
  --db_uri=mongodb://172.22.0.2/open5gs \
  add 001011234567895 8baf473f2f8fd09487cccbd7097c6862 11111111111111111111111111111111

# 5. Start the fake tower and the victim phone (from this repo's backend/ folder)
cd ../rogue-base-station-simulator/backend
docker compose -f rogue-gnb.yaml up -d
docker logs rogue_gnb | grep "NG Setup"                     # -> successful
docker compose -f victim-ue.yaml up -d                      # null scheme: IMSI leaks
docker logs victim_ue | grep "Registration is successful"

# Profile A instead (IMSI hidden): stop the first UE, start the protected one
docker compose -f victim-ue.yaml down
docker compose -f victim-ue-protected.yaml up -d
```

**Shut down:**

```bash
docker compose -f victim-ue.yaml down
docker compose -f victim-ue-protected.yaml down
docker compose -f rogue-gnb.yaml down
cd ../../docker_open5gs && docker compose -f sa-deploy.yaml down
```

**Expected result:** the fake tower logs `NG Setup successful`, and the victim
logs `Initial Registration is successful`, proving a phone registered to the
real core **through the fake tower**.

## 6. Viewing the traffic in Wireshark

**Real capture from the backend** (already included, no Docker needed to view):

1. Open `backend/capture/attach.pcap` in Wireshark.
2. Apply the filter `nas-5gs`.
3. Open *Registration request → 5GS mobile identity*. You will see
   `Protection scheme: NULL (0)` and **`MSIN: 1234567895`**: the identity
   leaked in clear.
4. Open `backend/capture/attach-protected.pcap` for comparison. It shows
   `ECIES scheme profile A (1)` and only ciphertext, with no MSIN.

To record a fresh capture, see step 6 of `backend/README.md` or run
`backend/capture/capture.sh`.

**Simulated downgrade from the web app:** in the Downgrade Lab press *Run full
scenario*, then *Export for Wireshark (.pcap)*. Wireshark decodes the messages
itself (NAS-5GS, NAS-EPS, GSM RR), for example *5GMM cause: N1 mode not allowed
(27)*.

## 7. File structure

```
index.html              the single-page web app (six views)
tests.html, tests.js    the test runner and the 42-check test suite
css/style.css           the theme
js/
  utils.js              small helpers
  simulator.js          shared state (single source of truth)
  radio.js              path loss, signal strength, cell ranking, takeover distance
  suci.js               real SUCI (ECIES Profile A) encryption
  identity.js           the 4G / 5G / null-scheme identity scenarios
  attack.js             downgrade state machine, signalling trace, .pcap export
  defence.js            defence switches, replay, comparison matrix
  detector.js           event-based rogue tower detector
  walkthrough.js        the animated narrated story
  live-data.js          snapshot of the real data captured from the Open5GS backend
  live.js               renders the Live 5G Core view
  ui.js                 rendering and controls
backend/
  README.md             full backend guide and troubleshooting
  rogue-gnb.yaml        Docker Compose: the fake tower
  victim-ue.yaml        Docker Compose: victim phone, null SUCI (IMSI leaks)
  victim-ue-protected.yaml  Docker Compose: victim phone, Profile A (IMSI hidden)
  config/               UERANSIM configs for the fake tower and both phones
  ueransim-v327/        Dockerfile that builds UERANSIM v3.2.7 (adds Profile A)
  capture/              capture script and the real .pcap evidence
```

## 8. What is real and what is simulated

| Part of the attack | Where | Real or simulated |
|---|---|---|
| Fake tower registers to a core (NG Setup) | Backend | **Real** (Open5GS + UERANSIM) |
| Victim registers through the fake tower | Backend | **Real** 5G-NAS registration |
| IMSI leak with the null SUCI scheme | Backend | **Real**, visible in Wireshark |
| SUCI concealment (ECIES Profile A) | Backend + web app | **Real** cryptography |
| Signal-strength lure | Web app | Simulated (UERANSIM has no radio model) |
| 5G → 4G → 2G downgrade, A5/0 | Web app | Simulated (a 5G standalone core has no 2G) |
| Defences and detector | Web app | Simulated, educational model |

## 9. Limitations

- The radio model is simplified (log-distance path loss, no fading), not the full
  3GPP cell selection procedure.
- The web app's SUCI crypto uses the correct algorithms but is not checked
  against the 3GPP TS 33.501 test vectors, and generates a fresh key each session.
- The downgrade messages are simulated. Real phone behaviour depends on the
  device and the network. A fake tower **cannot** break 5G authentication,
  because it does not hold the subscriber's secret key.
- The detector's scores are an educational heuristic, not an official threshold.
- The Live 5G Core view shows a saved snapshot of the backend run, so it works
  offline and on GitHub Pages; it does not connect to a running core.
