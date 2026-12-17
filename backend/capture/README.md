# Capturing the real signalling in Wireshark

The attach happens over **NGAP/5G-NAS on SCTP** between the gNBs and the
AMF (`172.22.0.10`, port `38412`). You capture it on the AMF container,
then open the file in Wireshark — the same tool your web app's `.pcap`
export targets, but now with *real* core traffic.

## 1. Record a capture file

Run this (from anywhere) **before** you start the victim UE, then start
the UE, let it register, and stop the capture with Ctrl+C:

```bash
docker run --rm -it --net container:amf nicolaka/netshoot \
  tshark -i any -f "sctp port 38412" -w /tmp/attach.pcap
```

Copy it out to open in the Wireshark GUI:

```bash
docker cp amf:/tmp/attach.pcap ./attach.pcap
```

(`capture.sh` in this folder does both steps.)

## 2. What to look for

Open `attach.pcap` in Wireshark and apply this display filter:

```
ngap || nas-5gs
```

Key packets, in order:

| Packet | What it proves |
| --- | --- |
| **NG Setup Request / Response** | the rogue gNB registered to the core as a tower |
| **InitialUEMessage / Registration request** | the victim attaching through the fake tower |
| **5GMM Registration request → 5GS mobile identity** | the **SUCI** |

Expand *5GS mobile identity* in the Registration request:

- With **`ue-null.yaml`** (scheme 0): the SUPI format is **IMSI** and you
  read **MCC 001 / MNC 01 / MSIN 1234567895** in clear — the identity leak.
- With **`ue-protected.yaml`** (Profile A): the SUPI format is **SUCI**,
  protection scheme **1**, and you see only the ECC ephemeral public key,
  the ciphertext and the MAC — no IMSI.

Export the IMSI-leak case side-by-side with your JS simulator to show the
reviewer the simulation matches reality.
