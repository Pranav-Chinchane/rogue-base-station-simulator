/* =========================================================================
   suci.js — REAL public-key encryption of the subscriber identity, using the
   browser's Web Crypto API. This follows the 3GPP SUCI ECIES Profile A
   construction (TS 33.501 Annex C):

     ephemeral X25519  ->  shared secret
     ANSI X9.63 KDF (SHA-256, hand-coded)  ->  enc key + ICB + MAC key
     AES-128-CTR  ->  ciphertext
     HMAC-SHA-256 (first 8 bytes)  ->  integrity tag

   This is genuine cryptography, not Base64 or a decorative placeholder.

   HONEST SCOPE: it uses the correct algorithms and structure, and encodes the
   MSIN as 3GPP BCD nibbles, but it is NOT validated against the TS 33.501
   Annex C.4.3 test vectors in this build, and it generates a fresh home-network
   key pair each session rather than using a provisioned key. So we demonstrate
   the mechanism; we do not claim byte-exact standards compliance.
   ========================================================================= */

const SUCI = (function () {

  let homeKeyPair = null;     // the home network's key pair (generated once)
  let current = null;         // the latest SUCI: { eph, ct, mac }

  /* ---- byte helpers ---- */
  function concat(arrays) {
    let len = 0;
    arrays.forEach((a) => (len += a.length));
    const out = new Uint8Array(len);
    let off = 0;
    arrays.forEach((a) => { out.set(a, off); off += a.length; });
    return out;
  }
  function u32be(n) {
    return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  }
  function toHex(bytes) {
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /* MSIN (the subscriber digits) <-> BCD bytes, as 3GPP encodes them:
     two digits per byte, low nibble first, odd length padded with 0xF. */
  function bcdEncode(digits) {
    const out = [];
    for (let i = 0; i < digits.length; i += 2) {
      const lo = Number(digits[i]);
      const hi = i + 1 < digits.length ? Number(digits[i + 1]) : 0xF;
      out.push((hi << 4) | lo);
    }
    return new Uint8Array(out);
  }
  function bcdDecode(bytes) {
    let s = "";
    bytes.forEach((b) => {
      s += (b & 0x0F).toString();
      const hi = (b >> 4) & 0x0F;
      if (hi !== 0xF) s += hi.toString();
    });
    return s;
  }

  /* ---- ANSI X9.63 KDF (SHA-256). Web Crypto does NOT provide this, so we
     implement it: K = SHA-256(Z || counter || SharedInfo), counter from 1. ---- */
  async function x963kdf(Z, sharedInfo, lengthBytes) {
    const blocks = [];
    let counter = 1;
    let total = 0;
    while (total < lengthBytes) {
      const input = concat([new Uint8Array(Z), u32be(counter), sharedInfo]);
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
      blocks.push(digest);
      total += digest.length;
      counter++;
    }
    return concat(blocks).slice(0, lengthBytes);
  }

  /* Ensure the home network has a key pair (one per session). */
  async function ensureHomeKeys() {
    if (!homeKeyPair) {
      homeKeyPair = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]);
    }
    return homeKeyPair;
  }

  /* Derive the three sub-keys from a shared secret and the ephemeral key. */
  async function deriveKeys(Z, ephPubRaw) {
    const material = await x963kdf(Z, ephPubRaw, 64);
    return {
      ek: material.slice(0, 16),    // AES-128 key
      icb: material.slice(16, 32),  // initial counter block
      mk: material.slice(32, 64)    // HMAC key
    };
  }

  /* ---- Encrypt a SUPI into a SUCI (the phone's side). ----
     Returns hex strings for display plus keeps the raw bytes for decryption. */
  async function encrypt(supi) {
    await ensureHomeKeys();

    // The MSIN is the part after MCC(3) + MNC(2) for test PLMN 001/01.
    const msin = supi.slice(5);
    const plaintext = bcdEncode(msin);

    // Fresh ephemeral key pair for THIS encryption (so each SUCI differs).
    const eph = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]);
    const ephPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));

    // Shared secret with the home network's public key.
    const Z = await crypto.subtle.deriveBits({ name: "X25519", public: homeKeyPair.publicKey }, eph.privateKey, 256);
    const keys = await deriveKeys(Z, ephPubRaw);

    // Encrypt the identity with AES-128-CTR.
    const aesKey = await crypto.subtle.importKey("raw", keys.ek, { name: "AES-CTR" }, false, ["encrypt"]);
    const ct = new Uint8Array(await crypto.subtle.encrypt(
      { name: "AES-CTR", counter: keys.icb, length: 128 }, aesKey, plaintext));

    // Integrity tag: HMAC-SHA-256 over the ciphertext, first 8 bytes.
    const macKey = await crypto.subtle.importKey("raw", keys.mk, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const macFull = new Uint8Array(await crypto.subtle.sign("HMAC", macKey, ct));
    const mac = macFull.slice(0, 8);

    current = { eph: ephPubRaw, ct: ct, mac: mac };

    return {
      supi: supi,
      msin: msin,
      ephPub: toHex(ephPubRaw),
      sharedSecret: toHex(new Uint8Array(Z)),
      encKey: toHex(keys.ek),
      macKey: toHex(keys.mk),
      ciphertext: toHex(ct),
      mac: toHex(mac),
      suci: "0,1,0," + toHex(ephPubRaw) + toHex(ct) + toHex(mac) // schematic SUCI string
    };
  }

  /* ---- Decrypt the current SUCI as the home network, verifying integrity. ---- */
  async function decrypt() {
    if (!current || !homeKeyPair) return { ok: false, reason: "No SUCI yet." };

    const ephPub = await crypto.subtle.importKey("raw", current.eph, { name: "X25519" }, true, []);
    const Z = await crypto.subtle.deriveBits({ name: "X25519", public: ephPub }, homeKeyPair.privateKey, 256);
    const keys = await deriveKeys(Z, current.eph);

    // Verify the integrity tag first.
    const macKey = await crypto.subtle.importKey("raw", keys.mk, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const macFull = new Uint8Array(await crypto.subtle.sign("HMAC", macKey, current.ct));
    const expect = macFull.slice(0, 8);
    const macOk = expect.every((b, i) => b === current.mac[i]);

    if (!macOk) {
      return { ok: false, reason: "Integrity check FAILED — the SUCI was tampered with." };
    }

    // Decrypt.
    const aesKey = await crypto.subtle.importKey("raw", keys.ek, { name: "AES-CTR" }, false, ["decrypt"]);
    const pt = new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-CTR", counter: keys.icb, length: 128 }, aesKey, current.ct));
    const msin = bcdDecode(pt);

    return { ok: true, msin: msin, supi: "00101" + msin };
  }

  /* Verify integrity only (no decryption). */
  async function verify() {
    const r = await decrypt();
    return { ok: r.ok, reason: r.reason || "Integrity check passed." };
  }

  /* Tamper: flip one bit of the ciphertext so the next verify must fail. */
  function tamper() {
    if (!current) return false;
    current.ct[0] = current.ct[0] ^ 0x01;
    return true;
  }

  /* Null scheme: the SUPI is NOT concealed — shown here for comparison. */
  function nullScheme(supi) {
    const msin = supi.slice(5);
    return {
      supi: supi,
      msin: msin,
      suci: "0,1,0," + msin,   // protection scheme id 0 = null; SUPI in the clear
      note: "Null scheme: no encryption. The permanent identity is visible."
    };
  }

  return {
    encrypt: encrypt,
    decrypt: decrypt,
    verify: verify,
    tamper: tamper,
    nullScheme: nullScheme
  };
})();
