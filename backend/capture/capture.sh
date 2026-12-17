#!/usr/bin/env bash
# Capture the NGAP/5G-NAS signalling on the AMF, then copy the pcap out.
# Usage:
#   1. ./capture.sh            # starts capturing; leave it running
#   2. in another terminal, start the victim UE (see backend/README.md)
#   3. press Ctrl+C here once the UE has registered
set -e
echo "Capturing SCTP/38412 on the AMF container. Start the UE now, Ctrl+C when done..."
docker run --rm -it --net container:amf nicolaka/netshoot \
  tshark -i any -f "sctp port 38412" -w /tmp/attach.pcap || true
echo "Copying attach.pcap out of the AMF container..."
docker cp amf:/tmp/attach.pcap ./attach.pcap
echo "Done -> $(pwd)/attach.pcap  (open in Wireshark, filter: ngap || nas-5gs)"
