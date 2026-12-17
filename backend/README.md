# Open5GS backend — real 5G core + rogue tower

This backend turns the browser simulator into a **real** experiment. It
runs an actual **Open5GS 5G core** and attaches a **rogue gNB ("fake
tower")** built in **UERANSIM**. A victim UE registers through the fake
tower, and you capture the real **5G-NAS signalling and SUCI** in
Wireshark — both the **null-scheme leak** and the **Profile A concealed**
case.

> ✅ **Verified working on 17 Dec 2026.** Fake tower → `NG Setup
> successful`; victim UE → `Initial Registration is successful`.
> - **Null scheme:** SUCI shows **MSIN `1234567895` in clear** → `capture/attach.pcap`.
> - **Profile A:** SUCI shows only an ECC key + ciphertext, **no IMSI** → `capture/attach-protected.pcap`.

> **What is what.** Open5GS is the 5G **core network** (AMF, SMF, UPF,
> AUSF, UDM, …). It is *not* the tower. The **tower (gNB)** and the
> **phone (UE)** are simulated in software by **UERANSIM**, over the real
> N2/NGAP interface. No radio is transmitted, so it is completely legal.
> Together they are a genuine CN/WMN stack.

> **See it in the website.** The web app has a **"Live 5G Core"** view
> that shows this real data (core status, the fake tower, the subscriber
> from MongoDB, the captured SUCI with a null/Profile-A toggle, and the
> real signalling trace). It reads a snapshot in `js/live-data.js`, so it
> works offline and on GitHub Pages.

## What the backend proves (and what stays simulated)

| Part of the project | Backend | Notes |
| --- | --- | --- |
| Tower registers to a core (NG Setup) | ✅ real | rogue gNB does real NGAP |
| Victim attaches through the fake tower | ✅ real | real Registration over 5G-NAS |
| IMSI leak via null SUCI | ✅ real | IMSI visible in Wireshark |
| SUCI concealment (ECIES Profile A) | ✅ real | IMSI hidden; key matched to the UDM |
| Signal-strength "lure" | ⚠️ simulator only | UERANSIM has no RF/signal model |
| 5G→4G→2G downgrade, A5/0 | ⚠️ simulator only | a 5G-SA core has no 2G; reflects real research |

Be straight with the reviewer: the backend makes the **registration +
identity (SUCI)** story real; the signal lure and the 2G downgrade remain
the documented JavaScript simulation.

## Prerequisites

- **Docker Desktop running** (Docker 29.x + Compose v2, WSL2 backend).
- **Git**, and **Wireshark** on the host.
- ~5 GB free disk. The UERANSIM build takes ~10 min (once).
- On **Windows Git Bash**, prefix commands that pass a container path
  with `MSYS_NO_PATHCONV=1` (otherwise `/open5gs/...` is rewritten). The
  commands below already do this where needed.

## Steps (verified)

### 1. Clone the Open5GS reference stack — with LF line endings
```bash
git clone --depth 1 https://github.com/herlesupreeth/docker_open5gs
cd docker_open5gs
git config core.autocrlf false
# Windows checkout gives scripts CRLF -> containers fail with
# "/bin/bash^M: bad interpreter". Convert them to LF:
find . -name '*.sh' -type f -exec sed -i 's/\r$//' {} +
```
Its `.env` already uses **MCC=001 / MNC=01 / TAC=1** — same as the web app.

### 2. Get the images
Core (pre-built, no compile):
```bash
docker pull ghcr.io/herlesupreeth/docker_open5gs:master
docker tag  ghcr.io/herlesupreeth/docker_open5gs:master docker_open5gs
```
RAN — build **UERANSIM v3.2.7** (the public image is v3.2.6, which only
does the null scheme; v3.2.7 adds SUCI Profile A). From this repo:
```bash
# (adjust the path to wherever you cloned this repo)
docker build -t docker_ueransim_v327 ../rogue-base-station-simulator/backend/ueransim-v327
```

### 3. Start the 5G core (skip metrics/grafana)
```bash
docker compose -f sa-deploy.yaml up -d \
  mongo nrf scp ausf udr udm pcf bsf nssf smf upf amf webui
docker ps            # all 13 should be "Up"
```

### 4. Provision the subscriber
Pass the DB name **`/open5gs`** (without it the driver writes to a `test`
DB → UDR 404). The OP value is stored as an **OPc**:
```bash
MSYS_NO_PATHCONV=1 docker exec amf /open5gs/misc/db/open5gs-dbctl \
  --db_uri=mongodb://172.22.0.2/open5gs \
  add 001011234567895 8baf473f2f8fd09487cccbd7097c6862 11111111111111111111111111111111
docker exec mongo mongosh open5gs --quiet --eval 'db.subscribers.countDocuments({})'   # -> 1
```

### 5. Start the rogue tower + victim UE (files in this folder)
From **this `backend/` directory**:
```bash
docker compose -f rogue-gnb.yaml up -d
docker logs rogue_gnb | grep "NG Setup"            # -> successful

# (a) null scheme — IMSI leaks
docker compose -f victim-ue.yaml up -d
docker logs victim_ue | grep "Registration is successful"

# (b) Profile A — IMSI concealed (stop the null UE first, same IMSI)
docker compose -f victim-ue.yaml down
docker compose -f victim-ue-protected.yaml up -d
docker logs victim_ue_protected | grep "Registration is successful"
```

### 6. Capture in Wireshark
```bash
cd capture
MSYS_NO_PATHCONV=1 docker run -d --name capture_tshark --net container:amf \
  nicolaka/netshoot tshark -i any -f "sctp port 38412" -a duration:22 -w /tmp/cap.pcap
docker compose -f ../victim-ue.yaml restart        # or victim-ue-protected
sleep 24
docker cp capture_tshark:/tmp/cap.pcap ./attach.pcap
docker rm -f capture_tshark
```
Filter `ngap || nas-5gs`, open **Registration request → 5GS mobile
identity**:
- null: `Protection scheme: NULL (0)` and `MSIN: 1234567895`.
- Profile A: `ECIES scheme profile A (1)`, `Scheme output: …` (ciphertext), no MSIN.

### 7. Refresh the website snapshot (optional)
After a new capture, update the values in `../js/live-data.js` so the
web app's **Live 5G Core** view shows the latest data.

### 8. Shut down
```bash
docker compose -f victim-ue.yaml down
docker compose -f victim-ue-protected.yaml down
docker compose -f rogue-gnb.yaml down
cd ../../docker_open5gs && docker compose -f sa-deploy.yaml down
```

## How Profile A keys are matched

UERANSIM's UE needs the **public** key matching the core's UDM private
key. We derived it from `docker_open5gs`'s `hnet/curve25519-1.key`:
```bash
docker exec udm openssl pkey -in /open5gs/install/etc/open5gs/hnet/curve25519-1.key \
  -pubout -outform DER | tail -c 32 | xxd -p
# -> 28ea6090c84ba15d44cb19123a5d1a28c1aa560af6cad33f12afa660b821fa13
```
That value is `homeNetworkPublicKey` in `config/ue-protected.yaml`.

## Files here

| File | Purpose |
| --- | --- |
| `ueransim-v327/Dockerfile` | builds UERANSIM v3.2.7 (adds Profile A) |
| `config/rogue-gnb.yaml` | fake tower config (forged NCI `0x20`) |
| `config/ue-null.yaml` | victim UE, null SUCI → IMSI leaks |
| `config/ue-protected.yaml` | victim UE, Profile A → IMSI concealed |
| `rogue-gnb.yaml` / `victim-ue.yaml` / `victim-ue-protected.yaml` | compose files |
| `capture/attach.pcap` / `capture/attach-protected.pcap` | the captured evidence |

## Troubleshooting

- **NFs `Exited (126)` / `/bin/bash^M`:** CRLF — redo step 1's `sed` + `up -d --force-recreate`.
- **UE `Cannot find SUCI [404]`:** subscriber in wrong DB — re-add with `.../open5gs`.
- **UE `no cells in coverage`:** gNB/UE UERANSIM major versions differ (RLS mismatch) — use `docker_ueransim_v327` for both.
- **UE `homeNetworkPublicKey is too small`:** v3.2.7 needs a valid-length key even for null — keep the 64-hex value in `ue-null.yaml`.
