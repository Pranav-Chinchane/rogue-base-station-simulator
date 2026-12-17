/*
 * live-data.js — REAL data captured from the Open5GS backend.
 *
 * This is not simulated. It is the actual output of the running stack:
 *   - subscriber: read from the Open5GS MongoDB (open5gs.subscribers)
 *   - suci + trace: decoded by tshark/Wireshark from backend/capture/attach.pcap
 *     (a live capture of the victim UE registering through the rogue gNB)
 *
 * Captured on 2026-12-17. To refresh after a new capture, re-run the
 * backend (see backend/README.md) and update the values below, or use the
 * optional live bridge (backend/bridge) with the "Refresh from live core"
 * button in the Live 5G Core view.
 */
window.OPEN5GS_LIVE = {
  capturedAt: "2026-12-17",
  source: "backend/capture/attach.pcap + Open5GS MongoDB",

  core: {
    name: "Open5GS 5G SA core",
    status: "running",
    mongo: true,
    networkFunctions: [
      "AMF", "SMF", "UPF", "AUSF", "UDM",
      "UDR", "NRF", "SCP", "PCF", "BSF", "NSSF"
    ]
  },

  tower: {
    role: "Rogue gNB (fake tower)",
    software: "UERANSIM v3.2.7",
    plmn: "001 / 01",
    tac: 1,
    nci: "0x000000020",
    ip: "172.22.0.33",
    ngSetup: "successful"
  },

  subscriber: {
    imsi: "001011234567895",
    k: "8baf473f2f8fd09487cccbd7097c6862",
    opc: "11111111111111111111111111111111",
    apn: "internet",
    source: "Open5GS MongoDB (open5gs.subscribers)"
  },

  // The 5GS mobile identity decoded from the Registration Request.
  suci: {
    supiFormat: "IMSI",
    typeOfIdentity: "SUCI",
    mcc: "001",
    mnc: "01",
    routingIndicator: "0000",
    protectionScheme: "NULL scheme (0)",
    schemeId: 0,
    homeNetworkKeyId: 0,
    msin: "1234567895",
    fullImsi: "001011234567895",
    leaked: true,
    raw: "suci-0-001-01-0000-0-0-1234567895"
  },

  // The SAME phone/subscriber, but with SUCI Profile A (ECIES, X25519).
  // Captured from attach-protected.pcap (UERANSIM v3.2.7, home-network
  // public key matched to the core's UDM curve25519-1 key).
  suciProtected: {
    supiFormat: "IMSI",
    typeOfIdentity: "SUCI",
    mcc: "001",
    mnc: "01",
    routingIndicator: "0000",
    protectionScheme: "ECIES Profile A (1)",
    schemeId: 1,
    homeNetworkKeyId: 1,
    eccPublicKey: "1f5c4d3d0fc525d1e21921e1a0b3c6a848de26400dfba417bbbacd3ca05cb16a",
    schemeOutput: "1f5c4d3d0fc525d1e21921e1a0b3c6a848de26400dfba417bbbacd3ca05cb16a4079f9c8b4fad8fbe1cc492950",
    leaked: false
  },

  ue: {
    registration: "successful",
    pduSession: "successful",
    tunInterface: "uesimtun0 (192.168.100.2)"
  },

  // Real NGAP / 5G-NAS packets (SCTP port 38412), from tshark.
  // from/to: 172.22.0.33 = fake tower (gNB), 172.22.0.10 = core (AMF).
  trace: [
    { no: 1,  t: 0.000, from: "Fake tower", to: "Core (AMF)",  proto: "NGAP/NAS-5GS", info: "InitialUEMessage, Registration request" },
    { no: 3,  t: 0.291, from: "Core (AMF)", to: "Fake tower",  proto: "NGAP/NAS-5GS", info: "Authentication request" },
    { no: 4,  t: 0.296, from: "Fake tower", to: "Core (AMF)",  proto: "NGAP/NAS-5GS", info: "Authentication response" },
    { no: 5,  t: 0.330, from: "Core (AMF)", to: "Fake tower",  proto: "NGAP/NAS-5GS", info: "Security mode command" },
    { no: 6,  t: 0.334, from: "Fake tower", to: "Core (AMF)",  proto: "NGAP/NAS-5GS", info: "Security mode complete" },
    { no: 9,  t: 0.421, from: "Core (AMF)", to: "Fake tower",  proto: "NGAP/NAS-5GS", info: "InitialContextSetupRequest (Registration accept)" },
    { no: 10, t: 0.422, from: "Fake tower", to: "Core (AMF)",  proto: "NGAP",         info: "InitialContextSetupResponse" },
    { no: 12, t: 0.628, from: "Fake tower", to: "Core (AMF)",  proto: "NGAP/NAS-5GS", info: "Registration complete + PDU session request" },
    { no: 14, t: 0.726, from: "Core (AMF)", to: "Fake tower",  proto: "NGAP/NAS-5GS", info: "PDUSessionResourceSetupRequest" },
    { no: 16, t: 0.732, from: "Fake tower", to: "Core (AMF)",  proto: "NGAP",         info: "PDUSessionResourceSetupResponse" }
  ]
};
