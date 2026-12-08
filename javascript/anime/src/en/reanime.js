const mangayomiSources = [
  {
    "name": "ReAnime",
    "id": 631942785,
    "baseUrl": "https://reanime.cz",
    "lang": "en",
    "typeSource": "single",
    "iconUrl":
      "https://www.google.com/s2/favicons?sz=256&domain=https://reanime.cz",
    "dateFormat": "",
    "dateFormatLocale": "",
    "isNsfw": false,
    "hasCloudflare": false,
    "sourceCodeUrl":
      "https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/refs/heads/main/javascript/anime/src/en/reanime.js",
    "apiUrl": "https://reanime.cz",
    "version": "0.5.10",
    "isManga": false,
    "itemType": 1,
    "isFullData": false,
    "appMinVerReq": "0.5.0",
    "additionalParams": "",
    "sourceCodeLanguage": 1,
    "notes": "",
    "pkgPath": "anime/src/en/reanime.js",
  },
];

// ════════════════════════════════════════════════════════════════════════════
//  Pure-JS crypto (SHA-256 / HMAC / PBKDF2 / AES-256-CBC)
//
//  Mangayomi runs extensions in QuickJS, which has neither WebCrypto
//  (crypto.subtle) nor WebAssembly.  The flixcloud stream payload is protected
//  by an AES-256-CBC key derived through PBKDF2 + a per-request WASM cipher, so
//  every primitive below is reimplemented from scratch.  Each one was validated
//  byte-for-byte against the browser's native crypto.subtle / WebAssembly.
// ════════════════════════════════════════════════════════════════════════════

const _K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256(msg) {
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const l = msg.length, bitLen = l * 8;
  const total = (((l + 8) >> 6) + 1) << 6;
  const b = new Uint8Array(total);
  b.set(msg);
  b[l] = 0x80;
  for (let i = 0; i < 4; i++) b[total - 1 - i] = (bitLen >>> (8 * i)) & 0xff;
  const w = new Int32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++)
      w[i] = (b[off + 4 * i] << 24) | (b[off + 4 * i + 1] << 16) | (b[off + 4 * i + 2] << 8) | b[off + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const y = w[i - 2], s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h0, bb = h1, c = h2, d = h3, e = h4, f = h5, g = h6, hh = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + _K256[i] + w[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & bb) ^ (a & c) ^ (bb & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + bb) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + hh) | 0;
  }
  const out = new Uint8Array(32), hs = [h0, h1, h2, h3, h4, h5, h6, h7];
  for (let i = 0; i < 8; i++) {
    out[4 * i] = (hs[i] >>> 24) & 0xff; out[4 * i + 1] = (hs[i] >>> 16) & 0xff;
    out[4 * i + 2] = (hs[i] >>> 8) & 0xff; out[4 * i + 3] = hs[i] & 0xff;
  }
  return out;
}

function sha256Hex(str) {
  const bytes = sha256(utf8(str));
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
  return s;
}

function hmacSha256(key, msg) {
  const blockSize = 64;
  let k = key;
  if (k.length > blockSize) k = sha256(k);
  const ki = new Uint8Array(blockSize), ko = new Uint8Array(blockSize);
  ki.set(k); ko.set(k);
  for (let i = 0; i < blockSize; i++) { ki[i] ^= 0x36; ko[i] ^= 0x5c; }
  const inner = new Uint8Array(blockSize + msg.length);
  inner.set(ki); inner.set(msg, blockSize);
  const ih = sha256(inner);
  const outer = new Uint8Array(blockSize + 32);
  outer.set(ko); outer.set(ih, blockSize);
  return sha256(outer);
}

// PBKDF2-HMAC-SHA256, single output block (dkLen <= 32).
function pbkdf2(password, salt, iterations, dkLen) {
  const block = new Uint8Array(salt.length + 4);
  block.set(salt);
  block[salt.length + 3] = 1;
  let u = hmacSha256(password, block);
  const t = u.slice();
  for (let i = 1; i < iterations; i++) {
    u = hmacSha256(password, u);
    for (let j = 0; j < 32; j++) t[j] ^= u[j];
  }
  return t.slice(0, dkLen);
}

// ── AES (decrypt only) ────────────────────────────────────────────────────────
const _AES_SBOX = new Uint8Array(256), _AES_INV = new Uint8Array(256);
(function () {
  let p = 1, q = 1;
  do {
    p = p ^ (p << 1) ^ ((p & 0x80) ? 0x11b : 0); p &= 0xff;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff; if (q & 0x80) q ^= 0x09;
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
    _AES_SBOX[p] = (x & 0xff) ^ 0x63;
  } while (p !== 1);
  _AES_SBOX[0] = 0x63;
  for (let i = 0; i < 256; i++) _AES_INV[_AES_SBOX[i]] = i;
})();

function _gmul(a, b) {
  let r = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) r ^= a;
    const hi = a & 0x80; a = (a << 1) & 0xff; if (hi) a ^= 0x1b; b >>= 1;
  }
  return r;
}

function _aesExpandKey(key) {
  const Nk = key.length >> 2, Nr = Nk + 6, w = new Array(4 * (Nr + 1));
  for (let i = 0; i < Nk; i++) w[i] = [key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]];
  let rcon = 1;
  for (let i = Nk; i < 4 * (Nr + 1); i++) {
    let t = w[i - 1].slice();
    if (i % Nk === 0) {
      t = [t[1], t[2], t[3], t[0]].map((x) => _AES_SBOX[x]);
      t[0] ^= rcon;
      rcon = ((rcon << 1) ^ ((rcon & 0x80) ? 0x1b : 0)) & 0xff;
    } else if (Nk > 6 && i % Nk === 4) {
      t = t.map((x) => _AES_SBOX[x]);
    }
    w[i] = w[i - Nk].map((x, j) => x ^ t[j]);
  }
  return w;
}

function _aesInvCipher(blk, w) {
  const Nr = (w.length >> 2) - 1;
  const s = [[], [], [], []];
  for (let i = 0; i < 16; i++) s[i % 4][(i / 4) | 0] = blk[i];
  const ark = (r) => { for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) s[row][c] ^= w[r * 4 + c][row]; };
  const isr = () => {
    for (let row = 1; row < 4; row++) {
      const t = [s[row][0], s[row][1], s[row][2], s[row][3]];
      for (let c = 0; c < 4; c++) s[row][c] = t[(c - row + 4) % 4];
    }
  };
  const isb = () => { for (let i = 0; i < 4; i++) for (let c = 0; c < 4; c++) s[i][c] = _AES_INV[s[i][c]]; };
  const imc = () => {
    for (let c = 0; c < 4; c++) {
      const a0 = s[0][c], a1 = s[1][c], a2 = s[2][c], a3 = s[3][c];
      s[0][c] = _gmul(a0, 14) ^ _gmul(a1, 11) ^ _gmul(a2, 13) ^ _gmul(a3, 9);
      s[1][c] = _gmul(a0, 9) ^ _gmul(a1, 14) ^ _gmul(a2, 11) ^ _gmul(a3, 13);
      s[2][c] = _gmul(a0, 13) ^ _gmul(a1, 9) ^ _gmul(a2, 14) ^ _gmul(a3, 11);
      s[3][c] = _gmul(a0, 11) ^ _gmul(a1, 13) ^ _gmul(a2, 9) ^ _gmul(a3, 14);
    }
  };
  ark(Nr);
  for (let r = Nr - 1; r >= 1; r--) { isr(); isb(); ark(r); imc(); }
  isr(); isb(); ark(0);
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = s[i % 4][(i / 4) | 0];
  return out;
}

function aesCbcDecrypt(key, iv, ct, keepPadding) {
  const w = _aesExpandKey(key);
  const out = new Uint8Array(ct.length);
  let prev = iv;
  for (let o = 0; o < ct.length; o += 16) {
    const blk = ct.slice(o, o + 16);
    const dec = _aesInvCipher(blk, w);
    for (let i = 0; i < 16; i++) out[o + i] = dec[i] ^ prev[i];
    prev = blk;
  }
  if (keepPadding) return out;
  const pad = out[out.length - 1];
  return out.slice(0, out.length - (pad > 0 && pad <= 16 ? pad : 0));
}

// ── Encoding helpers ──────────────────────────────────────────────────────────
function utf8(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff) {
      const c2 = str.charCodeAt(++i);
      c = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
      bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    } else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return new Uint8Array(bytes);
}

function utf8Decode(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length;) {
    const c = bytes[i++];
    if (c < 0x80) s += String.fromCharCode(c);
    else if (c < 0xe0) s += String.fromCharCode(((c & 0x1f) << 6) | (bytes[i++] & 0x3f));
    else if (c < 0xf0) s += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    else {
      const cp = ((c & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      const u = cp - 0x10000;
      s += String.fromCharCode(0xd800 + (u >> 10), 0xdc00 + (u & 0x3ff));
    }
  }
  return s;
}

const _B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function bytesToB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    s += _B64[b0 >> 2];
    s += _B64[((b0 & 3) << 4) | (b1 >> 4)];
    s += i + 1 < bytes.length ? _B64[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    s += i + 2 < bytes.length ? _B64[b2 & 63] : "=";
  }
  return s;
}
function b64ToBytes(str) {
  str = str.replace(/[^A-Za-z0-9+/=]/g, "");
  const out = [];
  let buf = 0, bits = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "=") break;
    const v = _B64.indexOf(ch);
    if (v < 0) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xff); }
  }
  return new Uint8Array(out);
}

// ════════════════════════════════════════════════════════════════════════════
//  Minimal WASM interpreter
//
//  flixcloud ships a tiny (~400-byte) WebAssembly module ("w_payload") with each
//  embed and randomizes its constants per request, so the cipher table can't be
//  hardcoded.  This interpreter executes the module's exported _s / _r functions
//  directly.  Validated against the native WebAssembly engine over many random
//  payloads + inputs.
// ════════════════════════════════════════════════════════════════════════════

function wasmModule(bytes) {
  const u8 = bytes;
  let pos = 0;
  const leb = () => { let r = 0, s = 0, b; do { b = u8[pos++]; r |= (b & 0x7f) << s; s += 7; } while (b & 0x80); return r >>> 0; };
  const sleb = () => { let r = 0, s = 0, b; do { b = u8[pos++]; r |= (b & 0x7f) << s; s += 7; } while (b & 0x80); if (s < 32 && (b & 0x40)) r |= (-1 << s); return r | 0; };

  const types = [], funcs = [], exports = {}, code = [], data = [];
  let mem = { min: 1 };
  pos = 8; // skip magic + version
  while (pos < u8.length) {
    const id = u8[pos++], size = leb(), secEnd = pos + size;
    if (id === 1) {
      const n = leb();
      for (let i = 0; i < n; i++) {
        pos++; // 0x60
        const np = leb(); const params = [];
        for (let j = 0; j < np; j++) params.push(u8[pos++]);
        const nr = leb(); const res = [];
        for (let j = 0; j < nr; j++) res.push(u8[pos++]);
        types.push({ params, res });
      }
    } else if (id === 3) {
      const n = leb();
      for (let i = 0; i < n; i++) funcs.push(leb());
    } else if (id === 5) {
      const n = leb();
      for (let i = 0; i < n; i++) { const fl = u8[pos++]; const mn = leb(); let mx = null; if (fl) mx = leb(); mem = { min: mn, max: mx }; }
    } else if (id === 6) {
      const n = leb();
      for (let i = 0; i < n; i++) { pos++; pos++; const op = u8[pos++]; if (op === 0x41) sleb(); pos++; }
    } else if (id === 7) {
      const n = leb();
      for (let i = 0; i < n; i++) {
        const nl = leb(); let nm = "";
        for (let j = 0; j < nl; j++) nm += String.fromCharCode(u8[pos++]);
        const kind = u8[pos++], idx = leb();
        exports[nm] = { kind, idx };
      }
    } else if (id === 10) {
      const n = leb();
      for (let i = 0; i < n; i++) {
        const cs = leb(), cend = pos + cs;
        const nl = leb(); let lc = 0;
        for (let j = 0; j < nl; j++) { const cnt = leb(); u8[pos++]; lc += cnt; }
        code.push({ localsCount: lc, bodyStart: pos, bodyEnd: cend });
        pos = cend;
      }
    } else if (id === 11) {
      const n = leb();
      for (let i = 0; i < n; i++) {
        leb(); // flag
        let off = 0; const op = u8[pos++]; if (op === 0x41) off = sleb(); pos++;
        const dl = leb(); const bb = u8.slice(pos, pos + dl); pos += dl;
        data.push({ off, bytes: bb });
      }
    }
    pos = secEnd;
  }

  const globals = [0];
  const M = new Uint8Array(Math.max(mem.min, 1) * 65536);
  data.forEach((d) => M.set(d.bytes, d.off));

  // advance past one instruction (immediates included)
  const skip = (p) => {
    const op = u8[p++];
    if (op === 0x02 || op === 0x03 || op === 0x04) return p + 1; // blocktype byte
    if (op === 0x0c || op === 0x0d || op === 0x10 || (op >= 0x20 && op <= 0x24)) { const sv = pos; pos = p; leb(); const np = pos; pos = sv; return np; }
    if (op === 0x41) { const sv = pos; pos = p; sleb(); const np = pos; pos = sv; return np; }
    if (op >= 0x28 && op <= 0x3e) { const sv = pos; pos = p; leb(); leb(); const np = pos; pos = sv; return np; }
    return p;
  };
  const matchEnd = (p) => {
    let depth = 0, q = p;
    while (q < u8.length) {
      const op = u8[q];
      if (op === 0x02 || op === 0x03 || op === 0x04) depth++;
      else if (op === 0x0b) { if (depth === 0) return q; depth--; }
      q = skip(q);
    }
    return u8.length;
  };

  function run(fidx, args) {
    const fn = code[fidx], ty = types[funcs[fidx]];
    const np = ty.params.length;
    const loc = new Int32Array(np + fn.localsCount);
    for (let i = 0; i < np; i++) loc[i] = args[i] | 0;
    const st = [], ctrl = [];
    let ip = fn.bodyStart;
    const END = fn.bodyEnd;
    const rdLeb = () => { let r = 0, s = 0, b; do { b = u8[ip++]; r |= (b & 0x7f) << s; s += 7; } while (b & 0x80); return r >>> 0; };
    const rdSleb = () => { let r = 0, s = 0, b; do { b = u8[ip++]; r |= (b & 0x7f) << s; s += 7; } while (b & 0x80); if (s < 32 && (b & 0x40)) r |= (-1 << s); return r | 0; };
    const branch = (k) => {
      const idx = ctrl.length - 1 - k, f = ctrl[idx];
      if (f.kind === 3) { ctrl.length = idx + 1; ip = f.start; }  // loop → jump to start
      else { ctrl.length = idx; ip = f.end + 1; }                  // block → jump past end
    };
    while (ip < END) {
      const op = u8[ip++];
      if (op === 0x02) { ip++; ctrl.push({ kind: 2, end: matchEnd(ip) }); }
      else if (op === 0x03) { ip++; ctrl.push({ kind: 3, start: ip, end: matchEnd(ip) }); }
      else if (op === 0x0b) { if (ctrl.length === 0) break; ctrl.pop(); }
      else if (op === 0x0c) { branch(rdLeb()); }
      else if (op === 0x0d) { const k = rdLeb(); if (st.pop()) branch(k); }
      else if (op === 0x0f) { break; }
      else if (op === 0x20) { st.push(loc[rdLeb()]); }
      else if (op === 0x21) { loc[rdLeb()] = st.pop(); }
      else if (op === 0x22) { loc[rdLeb()] = st[st.length - 1]; }
      else if (op === 0x23) { st.push(globals[rdLeb()]); }
      else if (op === 0x24) { globals[rdLeb()] = st.pop(); }
      else if (op === 0x41) { st.push(rdSleb()); }
      else if (op === 0x2d) { rdLeb(); const off = rdLeb(); const a = st.pop(); st.push(M[(a >>> 0) + off]); }
      else if (op === 0x3a) { rdLeb(); const off = rdLeb(); const v = st.pop(); const a = st.pop(); M[(a >>> 0) + off] = v & 0xff; }
      else if (op === 0x6a) { const b = st.pop(), a = st.pop(); st.push((a + b) | 0); }
      else if (op === 0x6b) { const b = st.pop(), a = st.pop(); st.push((a - b) | 0); }
      else if (op === 0x6c) { const b = st.pop(), a = st.pop(); st.push(Math.imul(a, b)); }
      else if (op === 0x71) { const b = st.pop(), a = st.pop(); st.push(a & b); }
      else if (op === 0x72) { const b = st.pop(), a = st.pop(); st.push(a | b); }
      else if (op === 0x73) { const b = st.pop(), a = st.pop(); st.push(a ^ b); }
      else if (op === 0x74) { const b = st.pop(), a = st.pop(); st.push((a << (b & 31)) | 0); }
      else if (op === 0x76) { const b = st.pop(), a = st.pop(); st.push((a >>> (b & 31)) | 0); }
      else if (op === 0x75) { const b = st.pop(), a = st.pop(); st.push((a >> (b & 31)) | 0); }
      else if (op === 0x4f) { const b = st.pop(), a = st.pop(); st.push((a >>> 0) >= (b >>> 0) ? 1 : 0); }
      else if (op === 0x49) { const b = st.pop(), a = st.pop(); st.push((a >>> 0) < (b >>> 0) ? 1 : 0); }
      else if (op === 0x48) { const b = st.pop(), a = st.pop(); st.push((a | 0) < (b | 0) ? 1 : 0); }
      else if (op === 0x46) { const b = st.pop(), a = st.pop(); st.push(a === b ? 1 : 0); }
      else if (op === 0x45) { const a = st.pop(); st.push(a === 0 ? 1 : 0); }
      else throw new Error("unsupported wasm opcode 0x" + op.toString(16));
    }
    return st.pop();
  }

  return {
    memory: M,
    call: (name, args) => run(exports[name].idx, args),
  };
}

// ════════════════════════════════════════════════════════════════════════════
//  Extension
// ════════════════════════════════════════════════════════════════════════════

const PAGE_SIZE = 30;
const EMBED_HOST = "https://flixcloud.cc";

// The site itself offers two servers per episode, HD-1 and HD-2 (see
// getVideoList) — but both point at the exact same video_id, just fetched
// through a different flixcloud gateway (fetch8 vs fetch9), so they are
// mirrors of one another rather than different encodes.  HD-1 is the default;
// HD-2 is only resolved if the viewer ticks it on too, as a backup.
//
// Independently of that, the segment *files* themselves are handed out on a
// mix of CDN mirrors (currently *.rundowncdn.top and *.atomic4cdn.top), which
// serve byte-identical files at the same path but do NOT behave the same for
// every player: atomic4cdn fails its TLS handshake under mbedtls
// ("mbedtls_ssl_handshake returned -0x3e80"), which is the TLS library in the
// iOS player — every segment then fails to open and the app jumps to the next
// episode.  rundowncdn works everywhere tested (desktop and the iOS-equivalent
// mpv/mbedtls stack), so a segment is always requested from rundowncdn.
//
// Which *vault* holds a video is NOT interchangeable, though: a given video
// exists on only some vaults, and any other one answers 404 for every segment
// (Fool Night lives on vault-98/99 but 404s on vault-90 and vault-93; One Piece
// is on 90 and 93).  Pinning one fixed vault (v0.3.2-v0.5.4) therefore broke
// every video that vault does not hold: all segments 404, the timeline races to
// the end and the app skips through the whole season.  So the vault the
// playlist names is kept; only an atomic4cdn (or other) host is swapped to the
// rundowncdn mirror of the same vault number.  This is an implementation
// detail, not something worth exposing as a "server" — it was briefly a picker
// of its own (v0.4.0) and just confused viewers who don't recognise CDN vault
// names as playback quality.
// Fallback only, for a playlist host that doesn't name a vault number.
const SEGMENT_HOST = "vault-93.rundowncdn.top";

// The rundowncdn host to fetch a segment from, given the host the playlist
// named: rundowncdn stays as is, anything else keeps its vault number.
function segmentHost(host) {
  if (/\.rundowncdn\.top$/i.test(host)) return host;
  const m = /^(vault-\d+)\./i.exec(host);
  return m ? m[1] + ".rundowncdn.top" : SEGMENT_HOST;
}

// The CDN wraps a segment requested with a fake image extension: a fake header
// (8 bytes for .png) and the MPEG-TS XORed with this fixed 16-byte key.
const SEGMENT_WRAP_KEY = [
  0x9d, 0x2a, 0xf1, 0x47, 0xb3, 0x8e, 0x5c, 0x70, 0xa6, 0x19, 0xe4, 0x3b, 0xd8, 0x62, 0x0f, 0xc5,
];

// See toEdl().  The lead is how far before a segment's first timestamp the seek
// is aimed; the fallback is the first timestamp assumed when it cannot be read
// (both renditions of the streams checked start at 1.4 s + a frame or two).
const EDL_PTS_LEAD = 0.05;
const EDL_PTS_FALLBACK = 1.4;

// The "latest aired" feed paginates by opaque cursor, while Mangayomi requests
// pages by number.  Mangayomi asks for pages sequentially as the user scrolls,
// so we remember the cursor that fetches each page.  page -> cursor ("" / null
// means "no cursor", i.e. the first page).
var _latestAiredCursors = {};

// getVideoList is called for both playback and download of the same episode;
// cache results briefly to avoid re-running the whole resolve/decrypt pipeline.
var _vlCache = {};
var _vlCacheTs = {};
var VL_CACHE_TTL_MS = 5 * 60 * 1000;

// Where the playlist helper (proxy/proxy.js or a deployed worker) lives, when it answered its
// health check lately: { base, ok, ts }. See playlistHost().
var _playlistHost = null;
var DEFAULT_PLAYLIST_HOST = "http://localhost:8765";

// Episodes whose file was already asked for ahead of time (anime|episode -> time), so opening
// one episode after another does not repeat the work for the same next episode.
var _prefetchedAt = {};
var PREFETCH_MEMO_MS = 20 * 60 * 1000;

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
  }

  getPreference(key) {
    return new SharedPreferences().get(key);
  }

  get supportsLatest() {
    return true;
  }

  get ua() {
    // Kept in step with the sec-ch-ua version advertised in cdnHeaders.
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36";
  }

  getBaseUrl() {
    return (this.getPreference("reanime_base_url") || this.source.baseUrl).replace(/\/$/, "");
  }

  get apiUrl() {
    // The API used to live on api.reanime.to; it is now same-origin with the
    // site, so this normally just tracks the base URL.
    return (this.source.apiUrl || this.getBaseUrl()).replace(/\/$/, "");
  }

  // Headers for the reanime.cz /api/v1 routes (no Cloudflare challenge, no auth).
  get apiHeaders() {
    return {
      "User-Agent": this.ua,
      "Accept": "application/json",
      "Origin": this.getBaseUrl(),
      "Referer": this.getBaseUrl() + "/",
    };
  }

  // Headers for the flixcloud.cc embed page + token endpoint (validates the
  // referring site domain).
  get embedHeaders() {
    return {
      "User-Agent": this.ua,
      "Referer": this.getBaseUrl() + "/",
    };
  }

  // Headers for the CDN hosts.  These are fronted by Cloudflare bot management
  // and hotlink-check against the *player's* origin (flixcloud.cc), not the
  // site.  The segment hosts in particular reject anything that does not look
  // like a browser XHR: the full client-hint + Sec-Fetch + Accept-Encoding set
  // is required, and dropping any of those groups turns a 200 into a 403.
  // (TLS fingerprint is not a factor — a stock client with these headers is
  // accepted; see memory/reanime-extension.md.)
  get cdnHeaders() {
    return {
      "User-Agent": this.ua,
      "Accept": "*/*",
      "Accept-Language": "en-US,en;q=0.9",
      // Must be present — omitting it is an instant 403 — but ask for no
      // compression: the CDN will otherwise gzip some .ts segments, and a
      // player whose HTTP stack does not transparently inflate would be handed
      // a gzip stream instead of MPEG-TS.  "identity" passes the WAF too.
      "Accept-Encoding": "identity",
      "Origin": EMBED_HOST,
      "Referer": EMBED_HOST + "/",
      "Sec-Fetch-Site": "cross-site",
      "Sec-Fetch-Mode": "cors",
      "Sec-Fetch-Dest": "empty",
      "sec-ch-ua": '"Chromium";v="135", "Not-A.Brand";v="8"',
      "sec-ch-ua-mobile": "?0",
      "sec-ch-ua-platform": '"Windows"',
    };
  }

  async getJSON(url, headers) {
    const res = await this.client.get(url, headers || this.apiHeaders);
    if (res.statusCode !== 200 || !res.body) throw new Error("HTTP " + res.statusCode + " for " + url);
    return JSON.parse(res.body);
  }

  // ── Listing helpers ──────────────────────────────────────────────────────

  titleByPref(title) {
    if (!title) return "";
    const pref = this.getPreference("reanime_title_lang") || "english";
    if (pref === "romaji") return title.romaji || title.english || title.user_preferred || title.native || "";
    if (pref === "native") return title.native || title.romaji || title.english || "";
    return title.english || title.romaji || title.user_preferred || title.native || "";
  }

  posterOf(item) {
    const c = item.cover_image || {};
    return c.large || c.extra_large || c.medium || "";
  }

  mapResults(list) {
    const self = this;
    const out = [];
    (list || []).forEach(function (m) {
      if (!m || !m.anime_id) return;
      const name = self.titleByPref(m.title);
      if (!name) return;
      out.push({ name: name, link: m.anime_id, imageUrl: self.posterOf(m) });
    });
    return out;
  }

  async searchAPI(extraQuery, page) {
    const offset = (page - 1) * PAGE_SIZE;
    const url = this.apiUrl + "/api/v1/search?q=&limit=" + PAGE_SIZE + "&offset=" + offset + extraQuery;
    const data = await this.getJSON(url);
    const list = this.mapResults(data.results);
    const total = data.total || 0;
    return { list: list, hasNextPage: offset + PAGE_SIZE < total };
  }

  async getPopular(page) {
    // Empty query is ordered by popularity by default.
    return await this.searchAPI("", page);
  }

  async fetchLatestAired(cursor) {
    const url = this.apiUrl + "/api/v1/home/latest-aired?limit=" + PAGE_SIZE +
      (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
    return await this.getJSON(url);
  }

  async getLatestUpdates(page) {
    page = page || 1;
    // Resolve the cursor for this page.  Normally page N's cursor was cached when
    // page N-1 was fetched; for a cold deep-page request we walk forward from the
    // deepest page we already know.
    if (page > 1 && _latestAiredCursors[page] === undefined) {
      let p = 1;
      while (_latestAiredCursors[p + 1] !== undefined) p++;
      for (; p < page; p++) {
        const prev = await this.fetchLatestAired(p === 1 ? null : _latestAiredCursors[p]);
        _latestAiredCursors[p + 1] = prev.has_more ? (prev.next_cursor || null) : null;
        if (!prev.has_more) break;
      }
    }
    if (page > 1 && !_latestAiredCursors[page]) return { list: [], hasNextPage: false };

    const data = await this.fetchLatestAired(page === 1 ? null : _latestAiredCursors[page]);
    _latestAiredCursors[page + 1] = data.has_more ? (data.next_cursor || null) : null;
    return { list: this.mapResults(data.data), hasNextPage: !!data.has_more };
  }

  async search(query, page, filters) {
    try {
      if (query && query.length > 0) {
        const offset = (page - 1) * PAGE_SIZE;
        const url = this.apiUrl + "/api/v1/search?q=" + encodeURIComponent(query) +
          "&limit=" + PAGE_SIZE + "&offset=" + offset;
        const data = await this.getJSON(url);
        return { list: this.mapResults(data.results), hasNextPage: offset + PAGE_SIZE < (data.total || 0) };
      }
      return await this.searchAPI(this.buildFilterQuery(filters), page);
    } catch (e) {
      return { list: [], hasNextPage: false };
    }
  }

  buildFilterQuery(filters) {
    let q = "";
    if (!filters) return q;
    try {
      // 0: genres (group), 1: format, 2: status, 3: season, 4: year
      const genres = [];
      if (filters[0] && filters[0].state) {
        for (const g of filters[0].state) if (g.state === true) genres.push(g.value);
      }
      if (genres.length) q += "&genre=" + genres.map(encodeURIComponent).join(",");

      const sel = (f) => (f && f.values && f.values[f.state] ? f.values[f.state].value : "");
      const fmt = sel(filters[1]); if (fmt) q += "&format=" + encodeURIComponent(fmt);
      const st = sel(filters[2]); if (st) q += "&status=" + encodeURIComponent(st);
      const se = sel(filters[3]); if (se) q += "&season=" + encodeURIComponent(se);
      const yr = sel(filters[4]); if (/^\d{4}$/.test(yr)) q += "&year=" + yr;
    } catch (e) { /* ignore malformed filter state */ }
    return q;
  }

  // ── Detail ───────────────────────────────────────────────────────────────

  statusCode(s) {
    switch ((s || "").toUpperCase()) {
      case "RELEASING": return 0;
      case "FINISHED": return 1;
      case "NOT YET RELEASED": return 4;
      case "CANCELLED": return 5;
      default: return 5;
    }
  }

  async getDetail(url) {
    const animeId = url.replace(/^.*\/anime\//, "").replace(/^\//, "");
    const info = await this.getJSON(this.apiUrl + "/api/v1/anime/" + animeId);

    const name = this.titleByPref(info.title);
    const cover = info.cover_image || {};
    const imageUrl = cover.extra_large || cover.large || cover.medium || "";
    const description = (info.description || "").replace(/<[^>]*>/g, "").replace(/\n{3,}/g, "\n\n").trim();
    const genre = info.genres || [];
    const status = this.statusCode(info.status);
    const anilistId = info.anilist_id;
    const isMovie = (info.format || "").toUpperCase() === "MOVIE";
    // reanime has no per-episode thumbnails for ongoing/recent anime; fall back
    // to the show's banner (then cover) so episodes aren't blank.
    const thumbFallback = info.banner_image || imageUrl || cover.large || "";

    const chapters = [];
    if (anilistId) {
      const episodes = await this.fetchAllEpisodes(animeId);
      episodes.forEach((ep) => {
        const num = ep.episode_number;
        let title = ep.title || "";
        if (!title || /^episode\s*\d+$/i.test(title)) title = "";
        const chName = isMovie ? (title || name) : ("E" + num + (title ? " — " + title : ""));
        const aired = ep.aired ? Date.parse(ep.aired) : NaN;
        chapters.push({
          name: chName,
          // "<anilistId>|<epNumber>" — getVideoList resolves the stream from these.
          url: anilistId + "|" + num,
          dateUpload: isNaN(aired) ? null : "" + aired,
          thumbnailUrl: ep.thumbnail || thumbFallback || null,
          scanlator: this.episodeBadge(ep),
          description: this.episodeDescription(ep),
        });
      });
      chapters.reverse(); // newest first
    }

    return {
      name: name,
      imageUrl: imageUrl,
      description: description,
      genre: genre,
      status: status,
      link: this.getBaseUrl() + "/anime/" + animeId,
      chapters: chapters,
    };
  }

  async fetchAllEpisodes(animeId) {
    const all = [];
    let offset = 0;
    // The API hands back the whole list in one request (1,179 One Piece
    // episodes in 0.27 s, against twelve sequential pages of 100); the loop
    // still pages if it is ever capped.
    const limit = 1000;
    for (let guard = 0; guard < 100; guard++) {
      const data = await this.getJSON(
        this.apiUrl + "/api/v1/anime/" + animeId + "/episodes?limit=" + limit + "&offset=" + offset
      );
      const batch = data.data || [];
      batch.forEach((e) => all.push(e));
      const total = data.total || all.length;
      offset += limit;
      if (offset >= total || batch.length === 0) break;
    }
    return all;
  }

  // The line under an episode's title in the list: which audio it has, plus
  // filler/recap.  The API flags each episode with subbed/dubbed, and they match
  // what the streams offer (a sub-only episode lists only "sub" servers).  An
  // episode carrying neither flag gets no audio label rather than a guess.
  episodeBadge(ep) {
    const hasSub = ep.subbed === true;
    const hasDub = ep.dubbed === true;
    let badge = hasSub && hasDub ? "Sub | Dub" : hasDub ? "Dub" : hasSub ? "Sub" : "";
    if (ep.is_filler) badge += (badge ? " • " : "") + "Filler";
    if (ep.is_recap) badge += (badge ? " • " : "") + "Recap";
    return badge || null;
  }

  // reanime usually leaves episode synopses empty, so compose a useful info
  // line from the metadata it does return (runtime, filler/recap). The
  // Japanese/romaji alternate titles are intentionally left out.
  episodeDescription(ep) {
    const base = (ep.description || "").replace(/<[^>]*>/g, "").trim();
    const parts = [];

    const dur = ep.duration;
    if (typeof dur === "number" && dur > 0) {
      // reanime is inconsistent: usually minutes (23) but sometimes seconds
      // (1438). Anything over ~3h is really seconds — normalise to minutes.
      const mins = dur > 180 ? Math.round(dur / 60) : dur;
      parts.push(mins + " min");
    } else if (typeof dur === "string" && dur.trim()) {
      parts.push(dur.trim());
    }

    if (ep.is_filler) parts.push("Filler");
    if (ep.is_recap) parts.push("Recap");

    const meta = parts.join("  ·  ");
    if (base && meta) return base + "\n\n" + meta;
    return base || meta || null;
  }

  // ── Video list ─────────────────────────────────────────────────────────────

  async getVideoList(url) {
    const parts = url.split("|");
    const anilistId = parts[0];
    const epNum = parts[1];
    if (!anilistId || !epNum) return [];

    const audioPref = this.getPreference("reanime_audio_pref") || "sub_dub";
    const serverKey = this.enabledServerIds().join(",");
    const cacheKey = url + "|" + audioPref + "|" + serverKey;
    const now = Date.now();
    if (_vlCache[cacheKey] && now - (_vlCacheTs[cacheKey] || 0) < VL_CACHE_TTL_MS) {
      return _vlCache[cacheKey];
    }

    // The flix route is on the site host and is no longer behind a Cloudflare
    // challenge — a plain request with a Referer is served normally.
    const flixUrl = this.getBaseUrl() + "/api/flix/" + anilistId + "/" + epNum;
    let flix;
    try {
      const res = await this.client.get(flixUrl, this.apiHeaders);
      if (res.statusCode !== 200 || !res.body) return [];
      flix = JSON.parse(res.body);
    } catch (e) {
      return [];
    }

    // The site lists each server (HD-1, HD-2) twice — once tagged dataType
    // "sub", once "dub" — but both rows carry the identical embed link, since
    // one embed always carries both audio tracks; dedupe by link.  Keep only
    // the servers the viewer ticked (see enabledServerIds), unless none of
    // them are present on this episode, in which case fall back to whatever
    // the site did offer rather than showing nothing.
    const embeds = this.embedsFromFlix(flix);
    if (embeds.length === 0) return [];

    // How many following episodes to keep prepared. Every episode opened asks for the next one's
    // file (a probe starts the host's build; one already built just answers), so after the first
    // episode of a sitting the next is always ready by the time it is opened.
    const ahead = parseInt(this.getPreference("reanime_prefetch"), 10);
    const prefetchCount = isNaN(ahead) ? 1 : ahead;
    this._whileBuilding = prefetchCount > 0 ? async () => this.prefetchNext(anilistId, epNum, prefetchCount) : null;

    let streams;
    try { streams = await this.getVideoListDirect(embeds, audioPref); } finally { this._whileBuilding = null; }
    if (streams.length === 0) return [];

    _vlCache[cacheKey] = streams;
    _vlCacheTs[cacheKey] = Date.now();
    return streams;
  }

  // The embeds to resolve for an episode, from the site's /api/flix answer.
  embedsFromFlix(flix) {
    const servers = (flix && flix.servers) || [];
    const wanted = this.enabledServerIds();
    const dedupe = (filterToWanted) => {
      const seen = {};
      const out = [];
      servers.forEach((s) => {
        const link = s.dataLink || "";
        const id = (s.serverName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!link || seen[link] || !/\/e\//.test(link)) return;
        if (filterToWanted && wanted.indexOf(id) < 0) return;
        seen[link] = true;
        out.push({ link: link, label: s.serverName || "HD" });
      });
      return out;
    };
    let embeds = dedupe(true);
    if (embeds.length === 0) embeds = dedupe(false);
    return embeds;
  }

  // Decrypt and build the stream client-side.  Ticked servers are resolved
  // side by side (only HD-1 by default, so this is normally just one chain);
  // each becomes its own quality entry labelled the way the site itself
  // labels it ("HD-1", "HD-2").
  async getVideoListDirect(embeds, audioPref) {
    this._segKey = null;
    const settled = await Promise.all(embeds.map(async (emb) => {
      try {
        return { emb: emb, r: await this.resolveEmbed(emb.link, audioPref) };
      } catch (e) {
        return { emb: emb, r: null };
      }
    }));
    const streams = [];
    settled.forEach(({ emb, r }) => {
      if (!r || !r.variants || r.variants.length === 0) return;
      r.variants.forEach((vrt) => {
        streams.push({
          url: vrt.url,
          originalUrl: vrt.originalUrl || vrt.url,
          quality: emb.label,
          // The player fetches the segments itself, so it needs the same
          // browser-shaped header set the CDN demands (see cdnHeaders). The direct
          // file only wants a Referer (see directVariants).
          headers: vrt.headers || this.cdnHeaders,
          subtitles: r.subtitles,
          audios: vrt.audios || [],
        });
      });
    });
    return streams;
  }

  // Resolve a flixcloud embed into one or more directly playable streams
  // (edl:// URLs plus separate audio tracks) and subtitles.
  // See memory/reanime-extension.md.
  async resolveEmbed(embedUrl, audioPref) {
    const pageRes = await this.client.get(embedUrl, this.embedHeaders);
    if (pageRes.statusCode !== 200 || !pageRes.body) return null;
    const html = pageRes.body;

    const dec = await this.decryptEmbed(html);
    if (!dec) return null;
    const masterUrl = dec.masterUrl;
    const pk = dec.pk;

    // Fastest route: play straight from the CDN. Its playlists are obfuscated, so the player is
    // given a plain copy served by the playlist helper (see cdnVariants); the video and key come
    // from the CDN itself and start in about a second. Needs the helper to be reachable, which
    // is checked first; without it, or if anything on this route fails, the routes below run.
    const host = await this.playlistHost();
    if (host) {
      try {
        const fast = await this.cdnVariants(host, masterUrl, pk, audioPref);
        if (fast.length > 0) return { variants: fast, subtitles: this.parseSubtitles(html) };
      } catch (e0) { /* fall through to the file */ }
    }

    // Ask for the direct file at once, in step with the slower playlist check below: it is what
    // plays when the CDN's segments cannot be played, and its build (see kickBuild) is the
    // longest part of opening an episode, so the clock should start as early as possible.
    const kick = this.kickBuild(html, masterUrl);
    let variants = [];
    try { variants = await this.buildVariants(masterUrl, pk, audioPref); } catch (e3) { variants = []; }
    // The CDN moved its segments to a host that serves them only AES-encrypted (no raw .ts),
    // which an EDL cannot play (see rawSegmentServed). The direct file needs no segments.
    if (variants.length === 0) variants = await this.directVariants(await kick);
    if (variants.length === 0) return null;
    return { variants: variants, subtitles: this.parseSubtitles(html) };
  }

  // Embed page -> the decrypted playlist URL and the key that unlocks its playlists: key
  // derivation from the page, the single-use token request, the WASM key schedule and the
  // AES layer. null when the page does not have the expected fields.
  async decryptEmbed(html) {
    const seed = this.matchOne(html, /obfuscation_seed:"([0-9a-f]+)"/);
    const wPayload = this.matchOne(html, /w_payload:"([A-Za-z0-9+/=]+)"/);
    const frag1B64 = this.matchOne(html, /kf_[0-9a-f]+:"([^"]+)"/);
    const ivB64 = this.matchOne(html, /ivf_[0-9a-f]+:"([^"]+)"/);
    if (!seed || !wPayload || !frag1B64 || !ivB64) return null;

    // Field-name map derived from the seed (6 chained SHA-256 rounds).
    let e = seed;
    for (let i = 0; i < 3; i++) e = sha256Hex(e + i);
    let s = e;
    for (let i = 0; i < 3; i++) s = sha256Hex(s + i);
    const keyFrag2Field = s.slice(0, 16) + "_" + s.slice(16, 24);
    const tokenField = e.slice(48, 64) + "_" + e.slice(56, 64);

    const keyFrag2B64 = this.matchOne(html, this.fieldRx(keyFrag2Field));
    const token = this.matchOne(html, this.fieldRx(tokenField));
    if (!keyFrag2B64 || !token) return null;

    // The encrypted manifest + a key fragment arrive via a single-use, IP-bound
    // token endpoint.
    const tk = await this.getJSON(EMBED_HOST + "/api/m3u8/" + token, this.embedHeaders);
    const vKey = sha256Hex(token + "vid").slice(0, 10);
    const tKey = sha256Hex(token + "key").slice(0, 10);
    const cipherB64 = tk[vKey];
    const fragTB64 = tk[tKey];
    if (!cipherB64 || !fragTB64) return null;

    // WASM module: _r derives the manifest-URL key (E); _c derives the 32-byte
    // key that XOR-decrypts the playlists themselves.
    const wasm = wasmModule(b64ToBytes(wPayload));
    const frag1 = b64ToBytes(frag1B64);
    const keyFrag2 = b64ToBytes(keyFrag2B64);
    const fragT = b64ToBytes(fragTB64);
    const k = frag1.length;
    const pA = 1000, pB = pA + k, pC = pB + k, pOut = pC + k;
    wasm.memory.set(frag1, pA);
    wasm.memory.set(keyFrag2, pB);
    wasm.memory.set(fragT, pC);
    wasm.call("_s", [parseInt(seed.slice(0, 8), 16) >>> 0]);
    wasm.call("_r", [pA, pB, pC, pOut, k]);
    const E = wasm.memory.slice(pOut, pOut + k);
    const pkPtr = wasm.call("_c", []);
    const pk = wasm.memory.slice(pkPtr, pkPtr + 32);

    // PBKDF2 + seed-xor + SHA-256 → AES-256 key → decrypt the manifest URL.
    const dk = pbkdf2(E, utf8(seed), 1000, 32);
    for (let i = 0; i < 32; i++) dk[i] ^= seed.charCodeAt(i % seed.length);
    const aesKey = sha256(dk);
    const masterUrl = utf8Decode(aesCbcDecrypt(aesKey, b64ToBytes(ivB64), b64ToBytes(cipherB64))).trim();
    if (!/^https?:\/\//.test(masterUrl)) return null;
    return { masterUrl: masterUrl, pk: pk };
  }

  // The playlist helper's address when it is switched on and answers its health check, else "".
  // The check also proves it is the helper and not something else on that port. The result is
  // kept for a minute so opening several episodes costs one request.
  async playlistHost() {
    let on = true;
    try { on = this.getPreference("reanime_cdn_stream") !== false; } catch (e) { on = true; }
    if (!on) return "";
    let raw = "";
    try { raw = String(this.getPreference("reanime_playlist_host") || "").trim(); } catch (e) { raw = ""; }
    if (!raw) raw = DEFAULT_PLAYLIST_HOST;
    if (!/^https?:\/\/[^/\s]+/.test(raw)) return "";
    const base = raw.replace(/\/+$/, "");
    const now = Date.now();
    if (_playlistHost && _playlistHost.base === base && now - _playlistHost.ts < 60000) return _playlistHost.ok ? base : "";
    let ok = false;
    try {
      const res = await new Client().get(base + "/health", {});
      ok = res.statusCode === 200 && /reanime-hls ok/.test(res.body || "");
    } catch (e) { ok = false; }
    _playlistHost = { base: base, ok: ok, ts: now };
    return ok ? base : "";
  }

  // The stream played from the CDN itself: the video's playlist and each audio track's, every
  // one an address on the playlist helper that carries a compact description of the decrypted
  // playlist (see proxy/reanime-hls.js), and the audio tracks handed over as `audios` the same
  // way the EDL route always did, in the viewer's preferred order. Throws when anything does
  // not look right (a segment the CDN refuses, a playlist that is not the expected shape) so
  // the caller falls back to the direct file.
  async cdnVariants(host, masterUrl, pk, audioPref) {
    const masterBase = this.baseOf(masterUrl);
    const master = await this.fetchPlaylist(masterUrl, pk);
    const parsed = this.parseMaster(master);

    let jobs;
    if (!parsed) {
      jobs = [{ text: master, base: masterBase, video: true }]; // already one flat playlist
    } else {
      jobs = [{ uri: parsed.videoUri, video: true }].concat(this.pickAudios(parsed.audios, audioPref).map((a) => ({ uri: a.uri, video: false, meta: a })));
    }
    const done = await Promise.all(jobs.map(async (j) => {
      try {
        let text = j.text, base = j.base;
        if (!text) {
          const u = this.absUrl(j.uri, masterBase);
          base = this.baseOf(u);
          text = await this.fetchPlaylist(u, pk);
        }
        const track = this.describeTrack(text, base);
        if (!track) throw new Error("playlist not describable");
        return { job: j, track: track };
      } catch (e) {
        if (j.video) throw e;
        return null;
      }
    }));
    const video = done[0];
    if (!video) return [];
    if (!(await this.cdnServes(video.track))) throw new Error("the CDN does not serve the segments");

    const headers = { "Referer": EMBED_HOST + "/" };
    // No ".m3u8" alias on the end (unlike the direct file's ".mkv"): that alias is what makes the
    // app's downloader accept an entry, and this stream cannot be downloaded properly - its
    // audio is separate, so the file would have no sound, and it needs the helper running.
    const addr = (t) => host + "/reanime/media.m3u8?d=" + this.b64url(JSON.stringify(t));
    const tracks = done.slice(1).filter((t) => t).map((t) => ({
      file: addr(t.track),
      label: t.job.meta.name || t.job.meta.lang || "Audio",
      dub: this.isDubTrack(t.job.meta),
    }));
    const wantDub = audioPref === "dub" || audioPref === "dub_sub";
    const ordered = tracks.filter((t) => t.dub === wantDub).concat(tracks.filter((t) => t.dub !== wantDub));
    const u = addr(video.track);
    return [{ url: u, originalUrl: u, headers: headers, audios: ordered.map((t) => ({ file: t.file, label: t.label })) }];
  }

  // One request for the first segment (a single byte of it): the CDN answers from here, with
  // just the Referer the player will send, before the player is pointed at it.
  async cdnServes(track) {
    try {
      const url = track.p + "0" + track.m + "." + this.EXT_BY_LETTER[track.e.charAt(0)];
      const res = await this.client.get(url, { "Referer": EMBED_HOST + "/", "Range": "bytes=0-0" });
      return res.statusCode === 200 || res.statusCode === 206;
    } catch (e) { return false; }
  }

  get EXT_BY_LETTER() { return { w: "webp", p: "png", t: "ts", j: "jpg", g: "jpeg", i: "image", m: "m4s", a: "aac" }; }

  b64url(text) {
    return bytesToB64(utf8(text)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // A decrypted media playlist as the compact description the playlist helper expands again
  // (format in proxy/reanime-hls.js), or null when it is not the plain shape that description
  // can carry: segments named <prefix>seg-<n><same text>.<ext> in order, at most one AES-128
  // key, no byte ranges, discontinuities or init segment.
  describeTrack(text, base) {
    if (/#EXT-X-(MAP|BYTERANGE|DISCONTINUITY)/.test(text)) return null;
    const keys = text.match(/#EXT-X-KEY:[^\n]*/g) || [];
    if (keys.length > 1) return null;
    let k = "", iv = "";
    if (keys.length === 1 && !/METHOD=NONE/.test(keys[0])) {
      const uri = /URI="([^"]+)"/.exec(keys[0]);
      if (!/METHOD=AES-128/.test(keys[0]) || !uri) return null;
      k = this.absUrl(uri[1], base);
      // "../" in the key's address: normalise it the way the player would.
      while (/\/[^/]+\/\.\.\//.test(k)) k = k.replace(/\/[^/]+\/\.\.\//, "/");
      const m = /IV=0x([0-9a-fA-F]+)/.exec(keys[0]);
      iv = m ? m[1] : "";
    }
    const letters = {};
    const table = this.EXT_BY_LETTER;
    Object.keys(table).forEach((l) => { letters[table[l]] = l; });
    let prefix = null, mid = null, e = "", runs = [], last = null, dur = 0, n = 0;
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.indexOf("#EXTINF:") === 0) { dur = parseFloat(line.slice(8)) || 0; continue; }
      if (!line || line.charAt(0) === "#") continue;
      const m = /^(.*\/seg-)(\d+)([^/]*?)\.([A-Za-z0-9]+)$/.exec(this.absUrl(line, base));
      if (!m || !letters[m[4]] || parseInt(m[2], 10) !== n || !(dur > 0)) return null;
      if (prefix === null) { prefix = m[1]; mid = m[3]; }
      else if (m[1] !== prefix || m[3] !== mid) return null;
      e += letters[m[4]];
      const us = Math.round(dur * 1e6);
      if (last && last.us === us) { last.n++; } else { last = { us: us, n: 1 }; runs.push(last); }
      dur = 0;
      n++;
    }
    if (n === 0 || !/^https:\/\//.test(prefix)) return null;
    const out = { k: k, p: prefix, m: mid, e: e, d: runs.map((r) => r.us.toString(36) + (r.n > 1 ? "*" + r.n : "")).join(",") };
    if (iv) out.i = iv;
    return JSON.stringify(out).length > 7000 ? null : out;
  }

  // The audio renditions to fetch for a preference: "sub only"/"dub only" drop the other one,
  // and if that leaves nothing (no dub on this episode, say) every rendition is kept rather
  // than handing back a silent video.
  pickAudios(audios, audioPref) {
    let wanted = audios;
    if (audioPref === "sub") wanted = audios.filter((a) => !this.isDubTrack(a));
    else if (audioPref === "dub") wanted = audios.filter((a) => this.isDubTrack(a));
    return wanted.length === 0 ? audios : wanted;
  }

  // A master playlist's audio renditions and its video variant (the tallest, ties by bandwidth),
  // or null when it is not a master at all (a flat media playlist).
  parseMaster(master) {
    if (master.indexOf("#EXT-X-STREAM-INF") < 0) return null;
    const lines = master.split("\n");
    const audios = []; // { uri, lang, name }
    let videoUri = null, streamInf = "", bestH = -1, bestBw = -1;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      if (l.indexOf("#EXT-X-MEDIA:") === 0 && l.indexOf("TYPE=AUDIO") >= 0) {
        const uri = (l.match(/URI="([^"]+)"/) || [])[1];
        if (uri) audios.push({
          uri: uri,
          lang: (l.match(/LANGUAGE="([^"]+)"/) || [])[1] || "",
          name: (l.match(/NAME="([^"]+)"/) || [])[1] || "",
        });
      } else if (l.indexOf("#EXT-X-STREAM-INF") === 0) {
        const next = (lines[i + 1] || "").trim();
        if (next && next.charAt(0) !== "#") {
          // Some shows list several renditions (1080p, 720p, 640x360) — keep
          // the tallest, falling back to the highest BANDWIDTH.  Taking the
          // last one listed played a 640x360 rendition on A Returner's Magic
          // Should Be Special S2.
          const h = parseInt((l.match(/RESOLUTION=\d+x(\d+)/) || [])[1] || "0", 10);
          const bw = parseInt((l.match(/BANDWIDTH=(\d+)/) || [])[1] || "0", 10);
          if (!videoUri || h > bestH || (h === bestH && bw > bestBw)) {
            videoUri = next; streamInf = l; bestH = h; bestBw = bw;
          }
        }
      }
    }
    return { audios: audios, videoUri: videoUri, streamInf: streamInf };
  }

  // Whether the segment a stream's EDL would start with is really served as raw MPEG-TS. The
  // EDL route needs that: each part is opened as a file of its own, so there is nowhere to
  // decrypt the HLS AES-128 form. Since 2026-12 the CDN (lostdreamland.cc) answers only the
  // encrypted .webp/.png names and 404s ".ts", so every segment of every EDL failed, the
  // timeline raced to the end and the player skipped through the episode.
  async rawSegmentServed(segUrl) {
    try {
      const res = await this.client.get(segUrl, Object.assign({}, this.cdnHeaders, { Range: "bytes=0-187" }));
      return (res.statusCode === 200 || res.statusCode === 206) && !!res.body && res.body.charCodeAt(0) === 0x47;
    } catch (e) { return false; }
  }

  // Start the direct file's build and report whether it is still going. The file is built on
  // request (about 60x real time, so ~25 s for a 24 minute episode, and the host serves none of
  // it before it is whole) and until then its link answers "202 building" with a little JSON,
  // which the player cannot open: Windows sat buffering, iOS skipped to the next episode.
  // Never rejects; null = no direct file for this embed.
  async kickBuild(html, masterUrl) {
    try {
      const headers = { "Referer": EMBED_HOST + "/" };
      const dl = this.downloadUrl(html, masterUrl);
      const building = await this.isBuilding(dl, headers);
      // The episodes after this one are prepared alongside (see prefetchNext) and their builds
      // started once this one is done. While this episode itself builds that is idle time; when
      // it was already built the preparation overlaps the rest of opening it.
      let prefetch = null;
      if (this._whileBuilding) {
        const run = this._whileBuilding;
        this._whileBuilding = null;
        prefetch = (async () => { try { return await run(); } catch (e) { return []; } })();
      }
      return { dl: dl, headers: headers, building: building, prefetch: prefetch };
    } catch (e) { return null; }
  }

  // One probe of the link, without following the redirect a ready file answers with. The
  // request itself is what starts a build.
  async isBuilding(dl, headers) {
    try {
      const c = new Client({ "useDartHttpClient": true, "followRedirects": false });
      const res = await c.get(dl, Object.assign({}, headers, { "Range": "bytes=0-0" }));
      return res.statusCode === 202;
    } catch (e) { return false; }
  }

  // The direct download of the same video: one MKV with the picture, the Japanese and English
  // audio and the embedded subtitles. Plays and seeks from a single file; the English track
  // is picked in the player's audio menu (the segment route could preselect it).
  async directVariants(kick) {
    if (!kick) return [];
    // Hand the player a file that is ready, never one still being built.
    await this.waitUntilBuilt(kick);
    // Now that this build is out of the way, start the next episodes' (prepared while waiting).
    // Held back until here so the host is not building them at the same time as this one,
    // which slowed this one by ~5 s when tried.
    if (kick.prefetch) {
      let queued = [];
      try { queued = (await kick.prefetch) || []; } catch (e) {}
      await Promise.all(queued.map((q) => this.isBuilding(q.dl, q.headers)));
    }
    // originalUrl is what the app plays first and what the downloader checks for a file
    // extension. It must open, so it is the same link; the extra query parameter (ignored by
    // the gateway, checked on fetch9 and fetch10) only gives it a ".mkv" ending. The
    // signed *.spacedl.top file the link redirects to was tried here and is not reliable
    // to open directly (429 Too Many Requests). url stays the link as given.
    return [{ url: kick.dl, originalUrl: kick.dl + "&x=.mkv", headers: kick.headers }];
  }

  // The video's direct download link: a progressive MKV holding the video, every audio track
  // and the embedded subtitles. It needs none of the CDN's segments, which is why it still
  // plays when the segment hosts change. Built from the embed page and the decrypted
  // playlist URL; the token is the playlist URL's own.
  downloadUrl(html, master) {
    const videoId = this.matchOne(html, /video_id:"([0-9a-f-]{36})"/) || this.matchOne(master, /\/_v7\/([0-9a-f-]{36})\//);
    const jwt = this.matchOne(master, /[?&]token=([^&]+)/);
    const origin = master.split("/_v7/")[0];
    if (!videoId || !jwt) throw new Error("no video id in the playlist URL");
    return origin + "/download/" + videoId + "?token=" + jwt;
  }

  // Block until the gateway has finished building the download. "<link>/progress" is a
  // server-sent-events stream that stays open and ends once the status is "ready", so reading
  // it is a wait with no timer needed (the app's JavaScript has none). Each round re-asks the
  // link itself, and it gives up after a few rounds or ~30 s so a very long file cannot
  // outlast the app's own 40 s limit for an extension call: the build carries on server
  // side, so the next try finds it done. The prefetch started in kickBuild runs alongside.
  async waitUntilBuilt(kick) {
    const started = Date.now();
    const progressUrl = kick.dl.replace(/(\/download\/[0-9a-f-]+)\?/, "$1/progress?");
    let building = kick.building;
    for (let round = 0; round < 3 && building; round++) {
      if (Date.now() - started > 30000) return;
      await Promise.all([
        (async () => { try { await this.client.get(progressUrl, kick.headers); } catch (e) {} })(),
        round === 0 ? kick.prefetch : null,
      ]);
      building = await this.isBuilding(kick.dl, kick.headers);
    }
  }

  // Prepare the episodes after this one so their files can be built ahead of being opened:
  // returns their download links, which directVariants probes (a probe is what starts a
  // build; a file that is already built just answers) once the current episode's own build is
  // done. It costs the site's page, the embed and its token per episode; the host does the
  // building. An episode asked for in the last PREFETCH_MEMO_MS is skipped. Failures just end
  // the list - this is a courtesy, not part of playing.
  async prefetchNext(anilistId, epNum, count) {
    const out = [];
    const n = parseInt(epNum, 10);
    if (isNaN(n) || !(count > 0)) return out;
    const now = Date.now();
    for (let k = 1; k <= count; k++) {
      const memo = anilistId + "|" + (n + k);
      if (_prefetchedAt[memo] && now - _prefetchedAt[memo] < PREFETCH_MEMO_MS) continue;
      try {
        const res = await this.client.get(this.getBaseUrl() + "/api/flix/" + anilistId + "/" + (n + k), this.apiHeaders);
        if (res.statusCode !== 200 || !res.body) break; // no such episode
        const embeds = this.embedsFromFlix(JSON.parse(res.body));
        if (embeds.length === 0) break;
        const page = await this.client.get(embeds[0].link, this.embedHeaders);
        if (page.statusCode !== 200 || !page.body) break;
        const dec = await this.decryptEmbed(page.body);
        if (!dec) break;
        out.push({ dl: this.downloadUrl(page.body, dec.masterUrl), headers: { "Referer": EMBED_HOST + "/" } });
        _prefetchedAt[memo] = now;
      } catch (e) { break; }
    }
    return out;
  }

  // ── HLS playlist decryption / rewrite ──────────────────────────────────────

  baseOf(u) { return u.slice(0, u.lastIndexOf("/") + 1); }
  absUrl(uri, base) { return /^https?:\/\//.test(uri) ? uri : base + uri; }

  // Turn a segment list into an mpv "edl://" URL — a playlist carried in the
  // URL itself, so the player needs neither a playlist file nor a proxy.
  //
  // Why not hand the player an HLS playlist: the CDN's own playlists are
  // randomly XOR-encrypted and name segments with fake extensions, so they have
  // to be rewritten, and a rewritten playlist has nowhere to live.  A data: URI
  // does not work — mpv only treats "scheme://" as a URL, so it tries to open
  // "data:application/…" as a file path, and even when forced through ffmpeg
  // it is not recognised as HLS.  An EDL is native to mpv (libmpv is what
  // Mangayomi embeds) and chains the segments into one continuous timeline.
  //
  // Each entry is "%<byte length>%<url>,start=<pts>,length=<seconds>"; the
  // length prefix makes the URL safe whatever characters it holds.
  //
  // Without "!delay_open" mpv opens every segment up front to learn its real
  // start time — measured at ~2.6 segments/s, so ~100 s of frozen spinner for
  // 260 segments, per track.  With it, segments open as playback reaches them,
  // but mpv can no longer discover where each one starts and assumes 0.  These
  // segments do not start at 0: each carries the running MPEG-TS timestamp
  // (video 1.483 s, then 7.489 s, 13.495 s…), so every segment after the first
  // reads as out of range, mpv skips it instantly, and the player sees the
  // stream "end" after the first ~6 s — Mangayomi then marks the episode done
  // and jumps to the next one.  So in lazy mode each part must carry its own
  // start=.  The first timestamp comes from the stream (firstPts) and each
  // following segment starts exactly one #EXTINF later (checked: 1.483 →
  // 7.489 = +6.006 for video, 1.414 → 7.4275 = +6.0135 for audio).
  //
  // The seek to start= is aimed EDL_PTS_LEAD s early on purpose.  Aimed at the
  // exact first-frame timestamp, ffmpeg's TS seek lands on the *next* keyframe
  // and each segment loses its first ~4.5 s; aimed a hair early it lands on the
  // segment's own start.  The cost is one frame trimmed per segment.
  toEdl(segs, mediaType, codec, pts0) {
    const parts = [];
    const lazy = !!codec;
    if (lazy) parts.push("!delay_open,media_type=" + mediaType + ",codec=" + codec);
    let at = (typeof pts0 === "number" ? pts0 : EDL_PTS_FALLBACK) - EDL_PTS_LEAD;
    segs.forEach((s) => {
      parts.push("%" + s.url.length + "%" + s.url + (lazy ? ",start=" + at.toFixed(4) : "") + ",length=" + s.dur);
      at += s.dur;
    });
    return "edl://" + parts.join(";");
  }

  // The AES-128 key a playlist advertises (#EXT-X-KEY … URI="key.bin",IV=0x…),
  // or null.  It never touches playback — segments requested as ".ts" are not
  // encrypted — but on the rundowncdn mirror it is the key for the disguised
  // ".png"/".webp" form, which firstPts reads.  The HD-2 playlists leave the tag
  // out although the CDN serves the very same encrypted form, so a playlist
  // without one reuses the key already seen for this video (this._segKey,
  // cleared per getVideoList).
  async segmentKey(text, base) {
    try {
      const tag = /#EXT-X-KEY:([^\n]*)/.exec(text);
      const uri = tag && /URI="([^"]+)"/.exec(tag[1]);
      const iv = tag && /IV=0x([0-9a-fA-F]{32})/.exec(tag[1]);
      if (!uri || !iv) return this._segKey || null;
      const res = await this.client.get(this.absUrl(uri[1], base), this.cdnHeaders);
      // application/octet-stream carries no charset: one character per byte.
      if (res.statusCode !== 200 || !res.body || res.body.length !== 16) return this._segKey || null;
      const key = new Uint8Array(16), ivb = new Uint8Array(16);
      for (let i = 0; i < 16; i++) {
        const c = res.body.charCodeAt(i);
        if (c > 255) return this._segKey || null;
        key[i] = c;
        ivb[i] = parseInt(iv[1].substr(2 * i, 2), 16);
      }
      this._segKey = { key: key, iv: ivb };
      return this._segKey;
    } catch (e) { return this._segKey || null; }
  }

  // The first presentation timestamp (seconds) in a rendition's first segment,
  // or null if it cannot be read — the caller then falls back to
  // EDL_PTS_FALLBACK, which is close enough to keep playing.
  //
  // The extension only sees response bodies as text, and ".ts" is served as
  // "text/…; charset=utf-8", which would mangle every byte above 0x7f.  The
  // ".png" form of the same segment is "image/png" with no charset, so it
  // arrives one character per byte.  What it holds depends on the mirror:
  //   atomic4cdn:   an 8-byte PNG signature, then the MPEG-TS XORed with
  //                 SEGMENT_WRAP_KEY;
  //   rundowncdn:   the MPEG-TS AES-128-CBC encrypted with the playlist's
  //                 #EXT-X-KEY (keyInfo).
  // A PES packet header carries the PTS in five bytes (33 bits, 90 kHz).  The
  // first one sits in the fourth packet, so 1 KB is plenty.  Everything is
  // sanity-checked, so a client that decodes differently just yields null.
  async firstPts(segUrl, keyInfo) {
    try {
      const q = segUrl.indexOf("?");
      const base = q < 0 ? segUrl : segUrl.slice(0, q);
      const url = base.replace(/\.ts$/, ".png");
      if (url === base) return null;
      const res = await this.client.get(url, Object.assign({}, this.cdnHeaders, { Range: "bytes=0-1023" }));
      if ((res.statusCode !== 206 && res.statusCode !== 200) || !res.body) return null;
      const s = res.body;
      if (s.length < 1024) return null;
      const raw = new Uint8Array(1024);
      for (let i = 0; i < 1024; i++) {
        const c = s.charCodeAt(i);
        if (c > 255) return null;
        raw[i] = c;
      }
      let ts;
      if (raw[0] === 0x89 && raw[1] === 0x50 && raw[2] === 0x4e && raw[3] === 0x47) {
        ts = new Uint8Array(1016);
        for (let i = 0; i < 1016; i++) ts[i] = raw[i + 8] ^ SEGMENT_WRAP_KEY[i & 15];
      } else if (keyInfo) {
        ts = aesCbcDecrypt(keyInfo.key, keyInfo.iv, raw, true);
      } else {
        return null;
      }
      const n = ts.length;
      if (ts[0] !== 0x47 || ts[188] !== 0x47) return null;
      for (let p = 0; p + 188 <= n; p += 188) {
        if (ts[p] !== 0x47) return null;
        const afc = (ts[p + 3] >> 4) & 3;
        if (!(ts[p + 1] & 0x40) || afc === 0 || afc === 2) continue; // no payload start here
        const o = p + 4 + (afc === 3 ? ts[p + 4] + 1 : 0);
        if (ts[o] !== 0 || ts[o + 1] !== 0 || ts[o + 2] !== 1) continue; // not a PES header
        if ((ts[o + 7] >> 6) < 2) continue; // carries no PTS
        const pts = ((ts[o + 9] >> 1) & 7) * 1073741824 + ts[o + 10] * 4194304 +
          (ts[o + 11] >> 1) * 32768 + ts[o + 12] * 128 + (ts[o + 13] >> 1);
        const sec = pts / 90000;
        return sec >= 0 && sec < 60 ? sec : null;
      }
    } catch (e) { /* fall through */ }
    return null;
  }

  // Codec names as mpv's !delay_open wants them, from the master's CODECS list.
  edlCodec(codecs, kind) {
    const c = codecs || "";
    if (kind === "video") return /avc1|h264/i.test(c) ? "h264" : /hvc1|hev1/i.test(c) ? "hevc" : "";
    return /mp4a/i.test(c) ? "aac" : "";
  }

  // A playlist is served either plain (#EXTM3U…) or base64(plaintext XOR pk).
  decryptPlaylist(body, pk) {
    const t = (body || "").trim();
    if (t.indexOf("#EXTM3U") === 0) return t;
    const raw = b64ToBytes(t);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw[i] ^ pk[i % pk.length];
    return utf8Decode(out);
  }

  async fetchPlaylist(u, pk) {
    const res = await this.client.get(u, this.cdnHeaders);
    if (res.statusCode !== 200 || !res.body) throw new Error("playlist HTTP " + res.statusCode);
    return this.decryptPlaylist(res.body, pk);
  }

  // The server ids ("hd1"/"hd2") the viewer has ticked.  HD-1 alone by
  // default, and if nothing valid is ticked.
  enabledServerIds() {
    let picked = null;
    try { picked = this.getPreference("reanime_servers"); } catch (e) { picked = null; }
    return picked && picked.length ? picked : ["hd1"];
  }

  // Rewrite every segment/URI line to an absolute URL, and ask the CDN for the
  // ".ts" form of each segment.
  //
  // Segments are disguised as static assets: the playlists address them with a
  // rotating fake extension — .png, .webp, .otf, .woff2, .ttf, .woff, .eot —
  // and for the image ones the CDN also wraps the payload in a matching fake
  // header (8-byte PNG / 12-byte RIFF-WEBP) and XOR-encrypts the rest with a
  // fixed 16-byte key, which the site's patched hls.js undoes in a custom
  // loader.  No ordinary player can do that.
  //
  // The disguise is chosen purely from the *requested* extension, though:
  // re-request the very same path as ".ts" and the CDN serves raw, unwrapped,
  // unencrypted MPEG-TS.  So normalise whatever extension the playlist used —
  // matching only the image ones is not enough, because roughly a fifth of the
  // segments carry a font extension, and ffmpeg's HLS allowed_extensions list
  // rejects .otf/.woff/.woff2/.ttf/.eot outright, which stalls playback into a
  // permanent buffer (see memory/hls-extension-picky).
  segmentUrl(uri, base) {
    const abs = this.absUrl(uri, base);
    const q = abs.indexOf("?");
    let path = q < 0 ? abs : abs.slice(0, q);
    const query = q < 0 ? "" : abs.slice(q);

    const slash = path.lastIndexOf("/");
    const file = path.slice(slash + 1);
    const dot = file.lastIndexOf(".");
    path = path.slice(0, slash + 1) + (dot > 0 ? file.slice(0, dot) : file) + ".ts";

    let out = path + query;
    return out.replace(/^(https?:\/\/)([^/]+)/i, (_, scheme, host) => scheme + segmentHost(host));
  }

  // The segments of a media playlist as {url, dur}, in order.
  //
  // The playlist also carries `#EXT-X-KEY:METHOD=AES-128,URI="key.bin"`, which
  // is deliberately ignored.  Segments requested as ".ts" arrive as plain
  // MPEG-TS (verified: sync byte 0x47 at every 188-byte boundary) — the key
  // belongs to the disguised .png/.webp form that the site's own player
  // decrypts, so honouring it would run a cipher over clear data.  An fMP4
  // playlist (EXT-X-MAP) cannot be expressed as an EDL, so it is refused.
  parseSegments(text, base) {
    if (text.indexOf("#EXT-X-MAP:") >= 0) return [];
    const segs = [];
    let dur = 0;
    text.split("\n").forEach((line) => {
      const t = line.trim();
      if (t.indexOf("#EXTINF:") === 0) {
        dur = parseFloat(t.slice(8)) || 0;
      } else if (t && t.charAt(0) !== "#") {
        segs.push({ url: this.segmentUrl(t, base), dur: dur });
        dur = 0;
      }
    });
    return segs;
  }

  // Fetches the master playlist and, if it references separate audio/video
  // renditions, the video playlist and each audio playlist — exactly once
  // each (skipping the audio rendition the "sub only"/"dub only" preference
  // rules out).  The video becomes one edl:// URL and every fetched audio
  // rendition another, handed to the player as external audio tracks with the
  // preferred one first.
  async buildVariants(masterUrl, pk, audioPref) {
    const masterBase = this.baseOf(masterUrl);
    const master = await this.fetchPlaylist(masterUrl, pk);

    // No variants → already a flat, muxed media playlist.
    if (master.indexOf("#EXT-X-STREAM-INF") < 0) {
      const flat = this.parseSegments(master, masterBase);
      if (flat.length === 0) return [];
      if (!(await this.rawSegmentServed(flat[0].url))) throw new Error("segments are not served as raw MPEG-TS");
      return [{ url: this.toEdl(flat, "video", "") }];
    }

    const parsed = this.parseMaster(master);
    const audios = parsed.audios, videoUri = parsed.videoUri, streamInf = parsed.streamInf;
    if (!videoUri) return [];

    const codecs = (streamInf.match(/CODECS="([^"]+)"/) || [])[1] || "";
    const vCodec = this.edlCodec(codecs, "video");
    const aCodec = this.edlCodec(codecs, "audio");

    // "Sub only"/"dub only" drop the other rendition before it is ever
    // fetched — three fewer requests (playlist, key, PTS probe) and a faster
    // start.  If that leaves nothing (the episode has no dub, say, and the
    // viewer asked for dub only), fetch every rendition instead of handing
    // back a silent video — the video itself carries no audio, HLS splits it
    // into these separate renditions.
    const wanted = this.pickAudios(audios, audioPref);

    // Each track is its own little chain — playlist, then its key, then the
    // first timestamp — and the chains do not depend on one another, so they run
    // side by side: the episode starts after the slowest chain, not after all of
    // them one by one (about 2.6 s of waiting for three tracks, measured).  A
    // failed audio track is just left out; a failed video track fails the lot.
    const jobs = [{ uri: videoUri, video: true }].concat(wanted.map((a) => ({ uri: a.uri, video: false, meta: a })));
    const done = await Promise.all(jobs.map(async (j) => {
      try {
        const u = this.absUrl(j.uri, masterBase);
        const base = this.baseOf(u);
        const text = await this.fetchPlaylist(u, pk);
        const segs = this.parseSegments(text, base);
        if (segs.length === 0) {
          if (j.video) throw new Error("empty video playlist");
          return null;
        }
        if (j.video && !(await this.rawSegmentServed(segs[0].url))) throw new Error("segments are not served as raw MPEG-TS");
        const codec = j.video ? vCodec : aCodec;
        // Only the lazy form needs it (see toEdl); one small ranged request.
        const pts = codec ? await this.firstPts(segs[0].url, await this.segmentKey(text, base)) : null;
        return { job: j, segs: segs, pts: pts };
      } catch (e) {
        if (j.video) throw e;
        return null;
      }
    }));
    const video = done[0];
    if (!video) return [];

    // Put the preferred audio first; the player can still switch to the rest.
    const wantDub = audioPref === "dub" || audioPref === "dub_sub";
    const tracks = done.slice(1).filter((t) => t).map((t) => ({
      segs: t.segs,
      pts: t.pts,
      label: t.job.meta.name || t.job.meta.lang || "Audio",
      dub: this.isDubTrack(t.job.meta),
    }));
    const ordered = tracks.filter((t) => t.dub === wantDub).concat(tracks.filter((t) => t.dub !== wantDub));

    return [{
      url: this.toEdl(video.segs, "video", vCodec, video.pts),
      audios: ordered.map((t) => ({ file: this.toEdl(t.segs, "audio", aCodec, t.pts), label: t.label })),
    }];
  }

  // English = "dub" here: reanime's only alternate audio rendition is the
  // English dub, everything else (invariably the Japanese original) is "sub".
  isDubTrack(a) {
    return /eng/i.test(a.lang) || /english|dub/i.test(a.name);
  }

  matchOne(str, rx) {
    const m = str.match(rx);
    return m ? m[1] : null;
  }

  // Build a regex for a (possibly quoted) object key → its string value.
  fieldRx(field) {
    const esc = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp('"?' + esc + '"?\\s*:\\s*"([^"]+)"');
  }

  // Mangayomi auto-selects a subtitle only on the first stream, matching
  // `subtitles.firstWhere(sub => sub.label == <app's default subtitle
  // language>, orElse: subtitles.first)` — so whatever is index 0 plays
  // automatically unless a label happens to equal the app's own language
  // setting exactly.  reanime's labels are descriptive ("English (Full
  // Subtitles [9volt])"), so that match essentially never hits and index 0
  // always wins.  Put the best full-English-dialogue track first.
  //
  // The site flags its own recommended track with `default:true`, and that
  // is usually the right call — but not always: anilist 21 ep15 flags
  // "Episode Name (Restyled By Simmsy)" as default, which is only the
  // title-card text, while a real "Full Subtitles (Restyled By Simmsy)" sits
  // right next to it unflagged. So `default:true` is trusted UNLESS it points
  // at something identifiably not full dialogue (signs-only, a title card),
  // in which case a label containing "full" wins instead, then any other
  // plain English track, then the AI-generated "Dubtitle" (timed to the dub,
  // lower quality but still full dialogue), then signs-only/title-card/other
  // languages last.  Verified against 14 episodes across 6 shows + a movie.
  parseSubtitles(html) {
    const block = this.matchOne(html, /subtitles:\[(.*?)\](?:,[a-zA-Z0-9_"])/);
    if (!block) return [];
    const objs = block.match(/\{[^}]*\}/g) || [];
    const subs = [];
    objs.forEach((o) => {
      const url = this.matchOne(o, /url:"([^"]+)"/);
      const lang = this.matchOne(o, /language:"([^"]+)"/);
      if (!url || !lang) return;
      subs.push({ file: url, label: lang, def: /default:true/.test(o) });
    });
    subs.sort((a, b) => {
      const ra = this.subtitleRank(a.label, a.def), rb = this.subtitleRank(b.label, b.def);
      if (ra !== rb) return ra - rb;
      return (b.def ? 1 : 0) - (a.def ? 1 : 0);
    });
    return subs.map((s) => ({ file: s.file, label: s.label }));
  }

  // Lower is more preferred — see parseSubtitles.
  subtitleRank(label, isDefault) {
    const l = (label || "").toLowerCase();
    const english = /^english\b/.test(l);
    const titleCardOrSignsOnly = /\bsigns?\b/.test(l) || /episode\s*name/.test(l);
    const aiDubtitle = /dubtitle/.test(l) || /\(ai\)/.test(l);
    if (english && /\bfull\b/.test(l)) return 0;
    if (english && isDefault && !titleCardOrSignsOnly) return 1;
    if (english && !titleCardOrSignsOnly && !aiDubtitle) return 2;
    if (english && aiDubtitle) return 3;
    return 4;
  }

  // ── Filters & preferences ──────────────────────────────────────────────────

  selectValues(arr) {
    const out = [{ type_name: "SelectOption", name: "Any", value: "" }];
    arr.forEach((x) => out.push({ type_name: "SelectOption", name: x.name, value: x.value }));
    return out;
  }

  getFilterList() {
    const genres = [
      "Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror",
      "Mahou Shoujo", "Mecha", "Music", "Mystery", "Psychological", "Romance",
      "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Suspense", "Thriller",
    ].map((g) => ({ type_name: "CheckBox", name: g, value: g }));

    return [
      { type_name: "GroupFilter", name: "Genres", state: genres },
      {
        type_name: "SelectFilter", name: "Format", state: 0,
        values: this.selectValues([
          { name: "TV", value: "TV" }, { name: "Movie", value: "MOVIE" },
          { name: "ONA", value: "ONA" }, { name: "OVA", value: "OVA" },
          { name: "Special", value: "SPECIAL" }, { name: "TV Short", value: "TV_SHORT" },
          { name: "Music", value: "MUSIC" },
        ]),
      },
      {
        type_name: "SelectFilter", name: "Status", state: 0,
        values: this.selectValues([
          { name: "Releasing", value: "Releasing" }, { name: "Finished", value: "Finished" },
          { name: "Not Yet Released", value: "Not Yet Released" }, { name: "Cancelled", value: "Cancelled" },
        ]),
      },
      {
        type_name: "SelectFilter", name: "Season", state: 0,
        values: this.selectValues([
          { name: "Winter", value: "WINTER" }, { name: "Spring", value: "SPRING" },
          { name: "Summer", value: "SUMMER" }, { name: "Fall", value: "FALL" },
        ]),
      },
      {
        type_name: "SelectFilter", name: "Year", state: 0,
        values: this.selectValues(this.yearOptions()),
      },
    ];
  }

  yearOptions() {
    const current = new Date().getFullYear() + 1;
    const out = [];
    for (let y = current; y >= 1960; y--) out.push({ name: "" + y, value: "" + y });
    return out;
  }

  getSourcePreferences() {
    return [
      {
        key: "reanime_base_url",
        editTextPreference: {
          title: "Override base URL",
          summary: "Change if the site moves to a new domain",
          value: "https://reanime.cz",
          dialogTitle: "Override base URL",
          dialogMessage: "",
        },
      },
      {
        key: "reanime_title_lang",
        listPreference: {
          title: "Preferred title language",
          summary: "",
          valueIndex: 1,
          entries: ["Romaji", "English", "Native"],
          entryValues: ["romaji", "english", "native"],
        },
      },
      {
        key: "reanime_servers",
        multiSelectListPreference: {
          title: "Servers",
          summary: "HD-1 by default. HD-1 and HD-2 are reanime's own two servers for an episode — mirrors " +
            "of the same video through a different gateway, not different quality — so this only matters " +
            "if HD-1 ever stalls or fails. Tick HD-2 too to add it as a backup in the quality picker.",
          values: ["hd1"],
          entries: ["HD-1 (default)", "HD-2"],
          entryValues: ["hd1", "hd2"],
        },
      },
      {
        key: "reanime_cdn_stream",
        checkBoxPreference: {
          title: "Stream from the CDN (fast start)",
          summary: "Plays reanime's own video servers directly, so an episode starts in about a second " +
            "instead of waiting ~25 s for the file to be built. Needs the playlist helper below to be " +
            "running (proxy/proxy.js on this PC, or a deployed worker); when it is not reachable the " +
            "direct file is used instead. Turn off to download episodes: only the direct file can " +
            "be downloaded (with its sound and subtitles).",
          value: true,
        },
      },
      {
        key: "reanime_playlist_host",
        editTextPreference: {
          title: "Playlist helper address",
          summary: "Where proxy/proxy.js runs (this PC by default) or the https address of a deployed worker.",
          value: DEFAULT_PLAYLIST_HOST,
          dialogTitle: "Playlist helper address",
          dialogMessage: "reanime hides its playlists, so the player is given a plain copy made by a small " +
            "helper: run \"node proxy/proxy.js\" on this PC (the default address), or deploy proxy/worker.js " +
            "as a Cloudflare Worker and paste its https address here (needed on iOS). The helper never " +
            "fetches the video; the player reads it from reanime's servers.",
        },
      },
      {
        key: "reanime_prefetch",
        listPreference: {
          title: "Prepare upcoming episodes",
          summary: "reanime builds each episode's file on request, which takes ~25 s the first time. " +
            "Opening an episode also asks for the next one(s) to be built, so after the first episode " +
            "the next opens at once. Costs a few extra requests per episode.",
          valueIndex: 1,
          entries: ["Off", "Next episode", "Next 2 episodes"],
          entryValues: ["0", "1", "2"],
        },
      },
      {
        key: "reanime_audio_pref",
        listPreference: {
          title: "Preferred audio",
          summary: "Choose playback order. When both tracks are selected the first plays automatically; " +
            "the second is available as a fallback in the player. \"X only\" also skips fetching the " +
            "other track, for a faster start.",
          valueIndex: 0,
          entries: [
            "Sub then Dub (Sub plays, Dub as backup)",
            "Dub then Sub (Dub plays, Sub as backup)",
            "Sub only",
            "Dub only",
          ],
          entryValues: ["sub_dub", "dub_sub", "sub", "dub"],
        },
      },
    ];
  }
}
