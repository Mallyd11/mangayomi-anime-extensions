const mangayomiSources = [
  {
    "name": "AllWish",
    "id": -228451656,
    "lang": "en",
    "baseUrl": "https://anirex.to",
    "iconUrl": "https://www.google.com/s2/favicons?sz=256&domain=https://anirex.to",
    "typeSource": "single",
    "itemType": 1,
    "version": "0.2.1",
    "pkgPath": "anime/src/en/allwish.js",
    "isManga": false,
    "isNsfw": false,
    "hasCloudflare": false,
    "isFullData": false,
    "appMinVerReq": "0.5.0",
    "sourceCodeUrl": "https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/refs/heads/main/javascript/anime/src/en/allwish.js",
    "dateFormat": "",
    "dateFormatLocale": "",
    "additionalParams": "",
    "sourceCodeLanguage": 1,
    "notes": "",
  },
];

// all-wish.me now redirects to anirex.to, a different site: a SvelteKit front end over an
// open JSON API at /api (Laravel-style pages: {data, meta:{current_page,last_page}}):
//   /anime/popular, /home/recent, /search?q&genres[]&format&status&season&season_year&country&sort
//   /anime/{slug}, /anime/{slug}/episodes?page    → AniList-keyed titles and episodes
//   /v1/watch/{anilistId}/{episode}               → {servers:[{player_url}]}, flixcloud embeds
// Everything below FX_FLIX is the flixcloud player support, ported from the 1Anime extension.

// The flixcloud embed player (see flixEmbed) protects the playlist URL with an AES-256-CBC key
// derived through PBKDF2 plus a tiny per-request WebAssembly cipher. Mangayomi runs
// extensions in QuickJS, which has neither WebCrypto nor WebAssembly, so every primitive is
// reimplemented here (ported from the ReAnime extension, which reads the same player; each
// was validated byte-for-byte against the browser's native crypto and WebAssembly).
var FX_FLIX = (function () {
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
  return { sha256: sha256, sha256Hex: sha256Hex, pbkdf2: pbkdf2, aesCbcDecrypt: aesCbcDecrypt,
    utf8: utf8, utf8Decode: utf8Decode, b64ToBytes: b64ToBytes, wasmModule: wasmModule };
})();

// English audio for the Dub entry (see englishAudioEdl). A segment the playlist puts on a
// host that iOS's TLS stack cannot reach (atomic4cdn) is moved to this rundowncdn mirror; one
// already on rundowncdn stays where it is, because this vault does not hold every video.
var FX_SEGMENT_HOST = "vault-93.rundowncdn.top";
// First audio timestamp assumed for every episode: what ffmpeg gives almost all of them (a
// few, such as One Piece, differ by under half a second).
var FX_AUDIO_PTS = 1.4;
// The two first-hop mirrors of a flixcloud video. One download token opens the file on both,
// so they are offered as two servers: switch when one is blocked or slow on someone's network.
var FX_SERVER_HOSTS = { "fetch8": "fetch8", "fetch9": "fetch9" };
// ~2.8 hours of 4 s segments. A movie of 2 h is ~1800 parts (~230 KB of URL); beyond this
// the plain file is used rather than hand the player an unreasonably large URL.
var FX_MAX_AUDIO_SEGMENTS = 2500;

var AW_GENRES = ["Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror",
  "Mahou Shoujo", "Mecha", "Music", "Mystery", "Psychological", "Romance", "Sci-Fi",
  "Slice of Life", "Sports", "Supernatural", "Thriller"];
var AW_SORTS = [["Popularity", "popularity"], ["Score", "score"], ["Year", "latest"]];
var AW_FORMATS = [["Any", ""], ["TV", "TV"], ["Movie", "MOVIE"], ["OVA", "OVA"], ["Special", "SPECIAL"],
  ["ONA", "ONA"], ["Music", "MUSIC"]];
var AW_STATUSES = [["Any", ""], ["Finished", "FINISHED"], ["Releasing", "RELEASING"],
  ["Not yet released", "NOT_YET_RELEASED"], ["Cancelled", "CANCELLED"]];
var AW_SEASONS = [["Any", ""], ["Winter", "WINTER"], ["Spring", "SPRING"], ["Summer", "SUMMER"], ["Fall", "FALL"]];
var AW_COUNTRIES = [["Any", ""], ["Japan", "JP"], ["South Korea", "KR"], ["China", "CN"], ["Taiwan", "TW"]];
var AW_PAGE_SIZE = 24;
var AW_PREFETCHED = {};

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
  }

  get ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
  }

  getHeaders(url) {
    return { "User-Agent": this.ua, "Referer": this.source.baseUrl + "/" };
  }

  get apiHeaders() {
    return { "User-Agent": this.ua, "Accept": "application/json", "Referer": this.source.baseUrl + "/" };
  }

  async api(path) {
    var res = await this.client.get(this.source.baseUrl + "/api" + path, this.apiHeaders);
    if (res.statusCode !== 200) throw new Error("AllWish API HTTP " + res.statusCode + " for " + path.split("?")[0]);
    return JSON.parse(res.body);
  }

  // ── Listings ──────────────────────────────────────────────────────────────

  get supportsLatest() { return true; }

  animeTitle(a) {
    return a.title_english || a.title_romaji || a.title_native || "";
  }

  async listing(path) {
    var json = await this.api(path);
    var items = json.data || [];
    var list = [];
    for (var i = 0; i < items.length; i++) {
      var a = items[i];
      if (!a || !a.slug) continue;
      list.push({ name: this.animeTitle(a), imageUrl: a.cover_image_url || "", link: this.source.baseUrl + "/anime/" + a.slug });
    }
    var m = json.meta || {};
    return { list: list, hasNextPage: (m.current_page || 0) < (m.last_page || 0) };
  }

  async getPopular(page) {
    return await this.listing("/anime/popular?page=" + page + "&per_page=" + AW_PAGE_SIZE);
  }

  async getLatestUpdates(page) {
    return await this.listing("/home/recent?page=" + page + "&per_page=" + AW_PAGE_SIZE);
  }

  // Filters are read by position (Mangayomi only round-trips type_name/name/state/values).
  async search(query, page, filters) {
    var p = [];
    if (query) p.push("q=" + encodeURIComponent(query));
    var f = filters || [];
    var pick = function (idx, table) {
      var st = f[idx] && typeof f[idx].state === "number" ? f[idx].state : 0;
      return table[st] ? table[st][1] : "";
    };
    var sort = pick(0, AW_SORTS);
    if (sort && sort !== "popularity") p.push("sort=" + sort);
    if (f[1] && Array.isArray(f[1].state)) {
      for (var g = 0; g < f[1].state.length; g++) {
        if (f[1].state[g] && f[1].state[g].state) p.push("genres%5B%5D=" + encodeURIComponent(f[1].state[g].value));
      }
    }
    var simple = [["format", 2, AW_FORMATS], ["status", 3, AW_STATUSES], ["season", 4, AW_SEASONS], ["country", 6, AW_COUNTRIES]];
    for (var s = 0; s < simple.length; s++) {
      var v = pick(simple[s][1], simple[s][2]);
      if (v) p.push(simple[s][0] + "=" + v);
    }
    var year = f[5] && typeof f[5].state === "string" ? f[5].state.trim() : "";
    if (/^\d{4}$/.test(year)) p.push("season_year=" + year);
    p.push("page=" + page, "per_page=" + AW_PAGE_SIZE);
    return await this.listing("/search?" + p.join("&"));
  }

  // ── Detail ────────────────────────────────────────────────────────────────

  statusCode(status) {
    return ({ "RELEASING": 0, "FINISHED": 1, "NOT_YET_RELEASED": 4, "CANCELLED": 5, "HIATUS": 6 })[status];
  }

  stripHtml(str) {
    return (str || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // /anime/{slug} or /watch/{slug}/{n}. Links saved by v0.1.x point at all-wish.me pages
  // that no longer exist; those throw a readable error asking for a fresh search.
  extractSlug(url) {
    var m = String(url).match(/\/(?:anime|watch)\/([^\/?#]+)/);
    if (!m || /all-wish\.me/.test(url)) {
      throw new Error("AllWish moved to anirex.to and this saved title points at the old site. Search for it again to open it.");
    }
    return m[1];
  }

  toEpochMs(dateStr) {
    if (!dateStr) return null;
    var t = Date.parse(String(dateStr).replace(" ", "T"));
    return isNaN(t) ? null : String(t);
  }

  async getDetail(url) {
    var slug = this.extractSlug(url);
    var meta = (await this.api("/anime/" + slug)).data || {};
    var anilistId = meta.anilist_id || meta.id;

    // 100 per page is the site's own page size; long shows (One Piece) take several pages.
    var eps = [];
    for (var page = 1; page <= 30; page++) {
      var ej = await this.api("/anime/" + slug + "/episodes?page=" + page);
      eps = eps.concat(ej.data || []);
      var m = ej.meta || {};
      if (!m.last_page || page >= m.last_page) break;
    }

    var audioPref = this.audioPref();
    var split = this.splitEpisodes();
    var self = this;
    var chapters = [];
    for (var i = 0; i < eps.length; i++) {
      var ep = eps[i];
      var sub = !!ep.has_sub, dub = !!ep.has_dub;
      if (!sub && !dub) continue;
      if (audioPref === "sub" && !sub) continue;
      if (audioPref === "dub" && !dub) continue;

      var label = "Episode " + ep.episode_number;
      if (ep.title && !/^Episode\s+[\d.]+$/i.test(ep.title)) label += " - " + ep.title;
      if (ep.filler) label += " (Filler)";
      // <anilist id>|<episode number>|<sub flag><dub flag>[|<s or d>]
      var epUrl = anilistId + "|" + ep.episode_number + "|" + (sub ? "1" : "0") + (dub ? "1" : "0");
      var date = this.toEpochMs(ep.air_date || ep.created_at);
      var mk = function (name, u, scanlator) {
        return { name: name, url: u, dateUpload: date, scanlator: scanlator };
      };
      if (split && sub && dub && audioPref !== "sub" && audioPref !== "dub") {
        // Dub first because the list is reversed below, which puts Sub on top.
        chapters.push(mk(label + " (Dub)", epUrl + "|d", "Dub"));
        chapters.push(mk(label, epUrl, "Sub"));
      } else {
        chapters.push(mk(label, epUrl, sub && dub ? "Sub & Dub" : (sub ? "Sub" : "Dub")));
      }
    }

    var description = this.stripHtml(meta.description);
    var extra = [];
    if (meta.title_romaji && meta.title_romaji !== this.animeTitle(meta)) extra.push(meta.title_romaji);
    if (meta.format) extra.push(meta.format + (meta.season_year ? " · " + (meta.season ? meta.season.charAt(0) + meta.season.slice(1).toLowerCase() + " " : "") + meta.season_year : ""));
    if (extra.length) description = (description ? description + "\n\n" : "") + extra.join("\n");

    return {
      name: this.animeTitle(meta),
      imageUrl: meta.cover_image_url || "",
      description: description,
      genre: meta.genres || [],
      author: (meta.studios || []).join(", "),
      status: this.statusCode(meta.status),
      link: this.source.baseUrl + "/anime/" + slug,
      chapters: chapters.reverse(),
    };
  }

  // ── Stream extraction ─────────────────────────────────────────────────────
  //
  // anirex.to's watch API answers with flixcloud embed pages (the same player 1Anime and
  // ReAnime read). Everything comes from that page: the video id, the subtitle list and a
  // fresh, IP-bound token that unlocks the encrypted playlist URL (see FX_FLIX). The token
  // inside that playlist URL also opens the direct MKV download, which is what plays.

  matchOne(str, rx) {
    var m = String(str || "").match(rx);
    return m ? m[1] : null;
  }

  fieldRx(field) {
    var esc = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp('"?' + esc + '"?\\s*:\\s*"([^"]+)"');
  }

  // base + a relative reference such as "../abc/audio/english.m3u8".
  resolveUrl(uri, base) {
    if (/^https?:\/\//i.test(uri)) return uri;
    var origin = (base.match(/^(https?:\/\/[^\/]+)/) || [])[1] || "";
    if (uri.charAt(0) === "/") return origin + uri;
    var dir = base.split("?")[0].slice(origin.length).split("/").slice(0, -1);
    var rel = uri.split("/");
    for (var i = 0; i < rel.length; i++) {
      if (rel[i] === "..") { if (dir.length > 1) dir.pop(); }
      else if (rel[i] !== ".") dir.push(rel[i]);
    }
    return origin + dir.join("/");
  }

  // A playlist is served either plain (#EXTM3U...) or as base64(text XOR key).
  playlistText(body, pk) {
    var t = String(body || "").trim();
    if (t.indexOf("#EXTM3U") === 0) return t;
    var raw = FX_FLIX.b64ToBytes(t);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw[i] ^ pk[i % pk.length];
    return FX_FLIX.utf8Decode(out);
  }

  // The subtitle entries of the embed page ({url:"...",language:"English (Full Subtitles)",
  // format:"ass",default:true}), reshaped like the old API's: label without the language
  // wrapper, lang "eng" for English. The list includes the signs-and-songs track itself now.
  parseEmbedSubtitles(html) {
    var out = [];
    var at = html.indexOf("subtitles:[");
    if (at < 0) return out;
    // Ends at "}]", not the first "]": release-group tags such as "[drawn-reality]" sit in names.
    var end = html.indexOf("}]", at);
    var block = html.slice(at + 11, end < 0 ? at + 11 : end + 1);
    var items = block.match(/\{[^{}]*\}/g) || [];
    for (var i = 0; i < items.length; i++) {
      var url = this.matchOne(items[i], /url:"([^"]+)"/);
      var language = this.matchOne(items[i], /language:"([^"]*)"/) || "";
      if (!url) continue;
      var english = /^english/i.test(language);
      var label = language.replace(/^English\s*\((.*)\)\s*$/i, "$1") || language;
      out.push({
        url: url,
        label: label,
        lang: english ? "eng" : language.split(/[\s(]/)[0].toLowerCase(),
      });
    }
    return out;
  }

  async flixEmbed(playerUrl) {
    var page = await this.client.get(playerUrl, { "User-Agent": this.ua, "Referer": this.source.baseUrl + "/" });
    var html = page.body || "";
    if (page.statusCode !== 200 || !html) throw new Error("embed page HTTP " + page.statusCode);

    var seed = this.matchOne(html, /obfuscation_seed:"([0-9a-f]+)"/);
    var wPayload = this.matchOne(html, /w_payload:"([A-Za-z0-9+\/=]+)"/);
    var frag1B64 = this.matchOne(html, /kf_[0-9a-f]+:"([^"]+)"/);
    var ivB64 = this.matchOne(html, /ivf_[0-9a-f]+:"([^"]+)"/);
    if (!seed || !wPayload || !frag1B64 || !ivB64) throw new Error("embed page changed (no key data)");

    // Field names are derived from the seed by six chained SHA-256 rounds.
    var e = seed;
    for (var i = 0; i < 3; i++) e = FX_FLIX.sha256Hex(e + i);
    var s = e;
    for (var j = 0; j < 3; j++) s = FX_FLIX.sha256Hex(s + j);
    var keyFrag2B64 = this.matchOne(html, this.fieldRx(s.slice(0, 16) + "_" + s.slice(16, 24)));
    var token = this.matchOne(html, this.fieldRx(e.slice(48, 64) + "_" + e.slice(56, 64)));
    if (!keyFrag2B64 || !token) throw new Error("embed page changed (no key fields)");

    // Single-use, IP-bound: one request per embed.
    var tr = await this.client.get("https://flixcloud.cc/api/m3u8/" + token, {
      "User-Agent": this.ua,
      "Accept": "application/json",
      "Referer": playerUrl,
    });
    if (tr.statusCode !== 200) throw new Error("token HTTP " + tr.statusCode);
    var tk = JSON.parse(tr.body);
    var cipherB64 = tk[FX_FLIX.sha256Hex(token + "vid").slice(0, 10)];
    var fragTB64 = tk[FX_FLIX.sha256Hex(token + "key").slice(0, 10)];
    if (!cipherB64 || !fragTB64) throw new Error("incomplete token response");

    var wasm = FX_FLIX.wasmModule(FX_FLIX.b64ToBytes(wPayload));
    var frag1 = FX_FLIX.b64ToBytes(frag1B64);
    var keyFrag2 = FX_FLIX.b64ToBytes(keyFrag2B64);
    var fragT = FX_FLIX.b64ToBytes(fragTB64);
    var k = frag1.length;
    var pA = 1000, pB = pA + k, pC = pB + k, pOut = pC + k;
    wasm.memory.set(frag1, pA);
    wasm.memory.set(keyFrag2, pB);
    wasm.memory.set(fragT, pC);
    wasm.call("_s", [parseInt(seed.slice(0, 8), 16) >>> 0]);
    wasm.call("_r", [pA, pB, pC, pOut, k]);
    var E = wasm.memory.slice(pOut, pOut + k);
    var pkPtr = wasm.call("_c", []);
    var pk = wasm.memory.slice(pkPtr, pkPtr + 32);

    var dk = FX_FLIX.pbkdf2(E, FX_FLIX.utf8(seed), 1000, 32);
    for (var d = 0; d < 32; d++) dk[d] ^= seed.charCodeAt(d % seed.length);
    var aesKey = FX_FLIX.sha256(dk);
    var master = FX_FLIX.utf8Decode(FX_FLIX.aesCbcDecrypt(aesKey, FX_FLIX.b64ToBytes(ivB64), FX_FLIX.b64ToBytes(cipherB64))).trim();
    if (!/^https?:\/\//.test(master)) throw new Error("playlist URL did not decrypt");

    var videoId = this.matchOne(html, /video_id:"([0-9a-f-]{36})"/) || this.matchOne(master, /\/_v7\/([0-9a-f-]{36})\//);
    var jwt = this.matchOne(master, /[?&]token=([^&]+)/);
    var origin = master.split("/_v7/")[0];
    if (!videoId || !jwt) throw new Error("no video id in the playlist URL");

    return {
      master: master,
      pk: pk,
      dl: origin + "/download/" + videoId + "?token=" + jwt,
      subtitles: this.parseEmbedSubtitles(html),
    };
  }

  // A server here is a first-hop mirror of the same file (see FX_SERVER_HOSTS).
  // fetch8 is not offered: it only redirects to dl.spacedl.top, which answered 429 (Cloudflare
  // 1027, its daily limit) on 2026-12-08. fetch9 serves the file itself. Each mirror builds
  // its own copy, so listing both would also mean waiting for two builds.
  get KNOWN_SERVERS() { return ["fetch9"]; }

  readPref(key, fallback) {
    var v;
    try { v = new SharedPreferences().get(key); } catch (e) {}
    return v === undefined || v === null || v === "" ? fallback : v;
  }

  // "sub_dub" | "dub_sub" | "sub" | "dub", matching AniKoto's own preference. An unset or
  // unknown value reads as "sub_dub".
  audioPref() {
    var a = this.readPref("allwish_pref_audio", "sub_dub");
    var valid = ["sub_dub", "dub_sub", "sub", "dub"];
    return valid.indexOf(a) >= 0 ? a : "sub_dub";
  }

  // Sub and Dub sit in the exact same file here - every stream carries both audio tracks
  // and every subtitle - so unlike AniKoto's genuinely separate sub/dub sources, this never
  // changes which bytes get fetched, only which labelled entries appear in the picker and
  // in what order. Mangayomi auto-plays the FIRST entry, so order is what "Sub then Dub" /
  // "Dub then Sub" actually control; picking either entry opens the identical stream, so
  // switching tracks for real is the player's own audio menu, same as if there were only one.
  entryKinds(hasSub, hasDub, audio) {
    if (audio === "sub") return hasSub ? ["Sub"] : (hasDub ? ["Dub"] : []);
    if (audio === "dub") return hasDub ? ["Dub"] : (hasSub ? ["Sub"] : []);
    if (!hasSub) return hasDub ? ["Dub"] : [];
    if (!hasDub) return ["Sub"];
    return audio === "dub_sub" ? ["Dub", "Sub"] : ["Sub", "Dub"];
  }

  // The servers listed in the player (see KNOWN_SERVERS).
  enabledServers() {
    return this.KNOWN_SERVERS.slice();
  }

  headerValue(headers, name) {
    if (!headers) return "";
    var want = name.toLowerCase();
    for (var k in headers) {
      if (String(k).toLowerCase() === want) return String(headers[k] || "");
    }
    return "";
  }

  // The tokenised link's path carries no extension, and the token is bound to that exact
  // path - appending anything to it, even before the query string, answers 400 Bad Request.
  // The direct file is built on request since 2026-12-08: flixcloud's gateway remuxes it on
  // the first ask (about 60x real time, ~25 s for a 24 minute episode) and until it is whole
  // the link answers "202 building" with a little JSON and serves no bytes at all, not even
  // a Range 0-0. The player cannot open that: Windows sat buffering forever and iOS skipped
  // to the next episode. So the link is probed first (the probe is also what starts a build)
  // and, while it builds, "<link>/progress" is read: a server-sent-events stream that ends
  // once the file is ready, which makes a wait with no timer (the app's JavaScript has none).
  async isBuilding(dl, headers) {
    try {
      var c = new Client({ "useDartHttpClient": true, "followRedirects": false });
      var h = {};
      for (var k in headers) h[k] = headers[k];
      h["Range"] = "bytes=0-0";
      var res = await c.get(dl, h);
      return res.statusCode === 202;
    } catch (e) { return false; }
  }

  // Gives up after a few rounds or ~30 s so a very long file cannot outlast the app's own
  // 40 s limit for an extension call; the build carries on server side, so a retry finds it
  // done. `alongside` runs during the first round (the next episode's preparation).
  async waitUntilBuilt(dl, headers, alongside) {
    var started = Date.now();
    var progressUrl = dl.replace(/(\/download\/[0-9a-f-]+)\?/, "$1/progress?");
    var self = this;
    var building = await this.isBuilding(dl, headers);
    for (var round = 0; round < 3 && building; round++) {
      if (Date.now() - started > 30000) break;
      await Promise.all([
        (async function () { try { await self.client.get(progressUrl, headers); } catch (e) {} })(),
        round === 0 ? alongside : null,
      ]);
      building = await this.isBuilding(dl, headers);
    }
    return building;
  }

  prefetchEnabled() {
    var v = this.readPref("allwish_pref_prefetch", true);
    return v === true || v === "true";
  }

  // The next episode's download link, so its build can be started ahead of being opened (a
  // probe is what starts a build; a file already built just answers). Never rejects; null
  // when there is no next episode or it cannot be resolved. An episode asked for in the last
  // 20 minutes is skipped.
  async nextEpisodeLink(anilistId, episode) {
    try {
      var n = Number(episode);
      if (!(n >= 0) || Math.floor(n) !== n) return null;
      var memo = anilistId + "|" + (n + 1);
      var now = Date.now();
      if (AW_PREFETCHED[memo] && now - AW_PREFETCHED[memo] < 20 * 60 * 1000) return null;
      var watch = await this.api("/v1/watch/" + anilistId + "/" + (n + 1));
      var players = [];
      var servers = watch.servers || [];
      for (var p = 0; p < servers.length; p++) if (servers[p] && servers[p].player_url) players.push(servers[p].player_url);
      if (!players.length) return null;
      var shared = await this.sharedStream(players);
      if (!shared.data) return null;
      AW_PREFETCHED[memo] = now;
      return shared.data.dl;
    } catch (e) { return null; }
  }

  // The master m3u8 carries the real resolution and the separate English audio rendition.
  // Resolution is not safe to assume - almost everything on this backend is 1080p, but an
  // obscure 2004 title (id 634) serves 712x478 - so it is read live. The playlist arrives
  // encrypted (see playlistText); `audio` is the absolute URL of the English rendition's
  // playlist, or null when the episode has none (some episodes list only the Japanese track).
  async masterInfo(masterUrl, headers, pk) {
    var info = { res: "", audio: null };
    try {
      var res = await this.client.get(masterUrl, headers);
      var body = this.playlistText(res.body, pk);
      var m = body.match(/RESOLUTION=\d+x(\d+)/);
      if (m) info.res = m[1] + "p";
      var lines = body.split("\n");
      for (var i = 0; i < lines.length; i++) {
        var l = lines[i];
        if (l.indexOf("#EXT-X-MEDIA:TYPE=AUDIO") !== 0) continue;
        var lang = (l.match(/LANGUAGE="([^"]*)"/) || [])[1] || "";
        var name = (l.match(/NAME="([^"]*)"/) || [])[1] || "";
        var uri = (l.match(/URI="([^"]*)"/) || [])[1];
        if (uri && (/^en/i.test(lang) || /english/i.test(name))) {
          info.audio = this.resolveUrl(uri, masterUrl);
          break;
        }
      }
      // Only AAC was measured to line up; anything else keeps the plain file.
      var codecs = (body.match(/CODECS="([^"]*)"/) || [])[1] || "";
      if (codecs && codecs.indexOf("mp4a") < 0) info.audio = null;
    } catch (e) {}
    return info;
  }

  // The English audio as the body of an mpv EDL (without the "edl://" prefix and without
  // the video): one lazily-opened part per segment, each carrying its own start= because
  // mpv cannot learn where an unopened segment starts (without it every segment after the
  // first reads as out of range). Opening them all up front instead costs ~2.6 segments/s,
  // i.e. minutes of frozen spinner. Segments are requested as ".ts", which the CDN answers
  // with raw unwrapped MPEG-TS (the disguised forms are not playable by ordinary players),
  // from a fixed rundowncdn mirror: atomic4cdn mirrors fail their TLS handshake under the
  // mbedtls stack iOS uses (ReAnime hit this), and rundowncdn answered every test. Needs only
  // the Referer the stream already carries. Returns null when anything cannot be confirmed
  // (no playlist, first timestamp unreadable, mirror refuses): the caller then falls back to
  // the plain file, which always plays.
  async englishAudioEdl(playlistUrl, headers, pk) {
    try {
      var res = await this.client.get(playlistUrl, headers);
      if (res.statusCode !== 200) return this.why("audio playlist HTTP " + res.statusCode);
      var pbase = playlistUrl.split("?")[0];
      pbase = pbase.slice(0, pbase.lastIndexOf("/") + 1);
      var lines = this.playlistText(res.body, pk).split("\n");
      var segs = [], dur = null;
      for (var i = 0; i < lines.length; i++) {
        var l = lines[i].replace(/\r$/, "");
        var m = l.match(/^#EXTINF:([\d.]+)/);
        if (m) { dur = m[1]; continue; }
        if (l && l.charAt(0) !== "#" && dur !== null) {
          segs.push({ url: /^https?:/i.test(l) ? l : pbase + l, dur: dur });
          dur = null;
        }
      }
      if (!segs.length || segs.length > FX_MAX_AUDIO_SEGMENTS) return this.why(segs.length + " audio segments");

      // Timestamps: reading the first one cost a request and always failed inside the app's
      // client anyway, so every episode starts at the usual 1.4 s (see FX_AUDIO_PTS).
      var urls = [], pinned = -1;
      for (var s = 0; s < segs.length; s++) {
        var u0 = segs[s].url.split("?")[0].replace(/\.[A-Za-z0-9]+$/, ".ts");
        if (/^https?:\/\/[^\/]*\.rundowncdn\.top\//i.test(u0)) {
          urls.push(u0);
        } else {
          urls.push(u0.replace(/^(https?:\/\/)[^\/]+/i, "$1" + FX_SEGMENT_HOST));
          if (pinned < 0) pinned = s;
        }
      }
      // Only a segment moved to the pinned vault needs checking that it holds this video.
      if (pinned >= 0) {
        var probe = {};
        for (var k in headers) probe[k] = headers[k];
        probe["Range"] = "bytes=0-187";
        var check = null;
        try {
          check = await this.client.get(urls[pinned], probe);
        } catch (e) {} // unverifiable from here; the player has its own network stack
        if (check && check.statusCode !== 200 && check.statusCode !== 206) return this.why("audio mirror HTTP " + check.statusCode);
      }

      var at = FX_AUDIO_PTS;
      var parts = ["!delay_open,media_type=audio,codec=aac", "!track_meta,lang=eng,title=English"];
      for (var u = 0; u < urls.length; u++) {
        parts.push("%" + urls[u].length + "%" + urls[u] + ",start=" + at.toFixed(4) + ",length=" + segs[u].dur);
        at += parseFloat(segs[u].dur);
      }
      return parts.join(";");
    } catch (e) {
      return this.why("audio error " + (e && e.message ? e.message : e));
    }
  }

  // Why the Dub entry fell back to the plain file, shown in its label (the fallbacks are
  // otherwise silent, which made an in-app-only failure impossible to see). Always null.
  why(reason) {
    this._why = String(reason).slice(0, 60);
    return null;
  }

  // Mangayomi reads the default audio and subtitle from the FIRST entry of a list and
  // re-applies the last-used track when another entry is picked, so choosing Sub or Dub
  // inside the player cannot change them. Listing each episode twice does: each one is its
  // own player session, led by its own kind.
  splitEpisodes() {
    var v = this.readPref("allwish_pref_split", false);
    return v === true || v === "true";
  }

  // Moves the kind the episode was opened as to the front of the entries.
  leadKinds(kinds, lead) {
    var want = lead === "d" ? "Dub" : (lead === "s" ? "Sub" : "");
    if (!want || kinds.indexOf(want) <= 0) return kinds;
    return [want].concat(kinds.filter(function (k) { return k !== want; }));
  }

  dubAudioEnabled() {
    var v = this.readPref("allwish_pref_dub_audio", true);
    return v !== false && v !== "false";
  }

  // The MKV embeds several English tracks, and the file's own "default" flag on them is not
  // reliable - Death Note E1 flags "Signs & Songs" (translates only on-screen text, meant to
  // accompany dub audio) as default instead of the real dialogue track sitting right next to
  // it. Mangayomi lets an extension force a different default via Video.subtitles: if that
  // list is non-empty, the app selects from IT at video-open time instead of trusting the
  // file - so ranking one candidate from the API's own subtitle list (already in `data`, no
  // extra request) and handing over just that one is enough to fix the default, while every
  // embedded track (all languages) stays reachable from the player's own subtitle menu as
  // always. Signs/songs-only and title-card-only tracks never win, even as a last resort -
  // the AI-generated dub captions are a lower-priority fallback but at least are dialogue.
  rankSubtitle(label) {
    label = String(label || "").toLowerCase();
    // Fansub groups abbreviate "Signs & Songs" many ways ("S&S", "SS", "Signs/Songs"...).
    // "Forced" tracks translate only on-screen text and foreign speech, never the dialogue.
    if (/\bs\s*(&|\+|and)\s*s\b|sign|song|forced|episode name|title.?card/.test(label)) return 0;
    if (/dubtitle|\bcc\b|closed.?caption/.test(label)) return 1;
    if (/\bfull\b|\bdialog(ue)?\b/.test(label)) return 3;
    return 2;
  }

  fullEnglishSubtitle(subs) {
    var best = null, bestRank = 0;
    for (var i = 0; i < (subs || []).length; i++) {
      var s = subs[i];
      var lang = String(s.lang || "").toLowerCase();
      if (!s.url || (lang !== "eng" && lang !== "en" && lang.indexOf("english") < 0)) continue;
      // An .ass keeps its styling; an OCR'd .srt or a bitmap .sup only wins when nothing else does.
      var base = this.rankSubtitle(s.label);
      var rank = base * 10 + (/\.ass(\?|$)/i.test(s.url) ? 2 : /\.srt(\?|$)/i.test(s.url) ? 1 : 0);
      if (base > 0 && rank > bestRank) { bestRank = rank; best = s; }
    }
    return best;
  }

  // For Dub-first listings the default subtitle is the English signs-and-songs track (it
  // only translates on-screen text and lyrics, which is all a viewer hearing the English dub
  // needs), not the full dialogue track that would just repeat what is being said. Only a
  // track the API actually offers can be forced: the embedded S&S track is not reachable
  // through Video.subtitles, so when the API does not list one nothing is forced and the
  // file's own default flag decides.
  signsSongsSubtitle(subs) {
    var best = null, bestFmt = -1;
    for (var i = 0; i < (subs || []).length; i++) {
      var s = subs[i];
      var lang = String(s.lang || "").toLowerCase();
      if (!s.url || (lang !== "eng" && lang !== "en" && lang.indexOf("english") < 0)) continue;
      if (!/\bs\s*(&|\+|and)\s*s\b|sign|song|forced/.test(String(s.label || "").toLowerCase())) continue;
      var fmt = /\.ass(\?|$)/i.test(s.url) ? 2 : /\.srt(\?|$)/i.test(s.url) ? 1 : 0;
      if (fmt > bestFmt) { bestFmt = fmt; best = s; }
    }
    return best;
  }

  // Does a leading chunk of an .ass file look like a signs-and-songs track? Its first events
  // are opening/ending lyrics and on-screen signs (styles such as OP_Eng, DN OP, Signs 2),
  // never ordinary dialogue; a full track gives itself away with a dialogue style.
  looksLikeSignsSongs(body) {
    if (String(body).indexOf("[Script Info]") < 0) return false;
    var lines = String(body).split("\n"), seen = 0, positive = false;
    for (var i = 0; i < lines.length && seen < 12; i++) {
      if (lines[i].indexOf("Dialogue:") !== 0) continue;
      var style = (lines[i].split(",")[3] || "").trim();
      // Only complete lines count: the chunk is cut mid-line.
      if (lines[i].split(",").length < 10) continue;
      seen++;
      if (/^(default|dialogue|main|italics?|thoughts?|narrat\w*|internal|flashback)/i.test(style)) return false;
      if (/(^|[^a-z])(op|ed|signs?|songs?|kara\w*|lyrics?|title|ts)([^a-z]|$)/i.test(style)) positive = true;
    }
    return seen >= 2 && positive;
  }

  // The site's subtitle list is incomplete: the MKV embeds a separate signs-and-songs track
  // and the CDN serves it as its own file, but the list often omits it (Death Note E1 lists
  // only the AI dub captions; Attack on Titan lists only the full track). On every title
  // checked the files sit side by side, signs and songs at eng_3.ass next to the full
  // eng_4.ass, and one token opens the whole directory. So when the list does not offer
  // one, the neighbours of the full track (and eng_3) are fetched a few KB at a time and
  // kept only if their content looks like signs and songs - a wrong guess forces nothing.
  async discoverSignsSongs(subs, headers) {
    try {
      var dir = null, query = "", prefix = "", anchor = 0;
      for (var i = 0; i < (subs || []).length; i++) {
        var m = String(subs[i].url || "").match(/^(https?:\/\/[^?]*\/subtitles\/[^\/?]+\/)([^\/?]+?)(?:\?(.*))?$/);
        if (!m) continue;
        if (!dir) { dir = m[1]; query = m[3] || ""; }
        var n = m[2].match(/^(.*?)eng_(\d+)\.ass$/);
        var lang = String(subs[i].lang || "").toLowerCase();
        if (n && /^en/.test(lang) && this.rankSubtitle(subs[i].label) >= 2) {
          dir = m[1]; query = m[3] || ""; prefix = n[1]; anchor = parseInt(n[2], 10);
          break;
        }
      }
      if (!dir) return null;
      // Neighbours of the full track (either side: Koi Kaze has the full track at eng_3 and
      // its signs and songs at eng_4), then eng_3. Never the full track itself.
      var tries = [];
      if (anchor > 1) tries.push(anchor - 1);
      if (anchor > 0) tries.push(anchor + 1);
      if (tries.indexOf(3) < 0 && anchor !== 3) tries.push(3);

      // A signs-and-songs track is a fraction of the full one. Its size, when both can be
      // read, rules out a neighbour that is just another full variant starting with a sign.
      var anchorTotal = 0;
      if (anchor) {
        try {
          var ar = await this.client.get(dir + prefix + "eng_" + anchor + ".ass" + (query ? "?" + query : ""), { "Range": "bytes=0-0" });
          anchorTotal = parseInt((this.headerValue(ar.headers, "content-range").split("/")[1] || "0"), 10) || 0;
        } catch (e) {}
      }
      // The extension's own HTTP client can fail where the player's does not (the app's
      // default client is a different stack), so a probe that THROWS proves nothing. If
      // none of them could be read at all, the first neighbour is used unverified - it is
      // the signs-and-songs file on every title but Koi Kaze - rather than losing it.
      var ruledOut = {};
      for (var k = 0; k < tries.length; k++) {
        var url = dir + prefix + "eng_" + tries[k] + ".ass" + (query ? "?" + query : "");
        var res;
        try {
          res = await this.client.get(url, { "Range": "bytes=0-6143" });
        } catch (e) {
          continue;
        }
        // Only a file that was read and is plainly something else rules a neighbour out; a
        // refusal or odd status from the extension's own client says nothing about the file.
        if (res.statusCode !== 200 && res.statusCode !== 206) continue;
        var total = parseInt((this.headerValue(res.headers, "content-range").split("/")[1] || "0"), 10) || 0;
        if (!this.looksLikeSignsSongs(res.body || "") || (anchorTotal && total && total >= anchorTotal * 0.9)) {
          ruledOut[tries[k]] = true;
          continue;
        }
        return { url: url, label: "Signs & Songs" };
      }
      // Nothing confirmed: take the first neighbour that was not ruled out.
      for (var g = 0; g < tries.length; g++) {
        if (!ruledOut[tries[g]]) return { url: dir + prefix + "eng_" + tries[g] + ".ass" + (query ? "?" + query : ""), label: "Signs & Songs" };
      }
    } catch (e) {}
    return null;
  }

  // The one subtitle forced on at video-open time: signs and songs when the list leads with
  // Dub (the English dub already says the dialogue), the full English dialogue otherwise.
  async defaultSubtitles(raw, first, headers) {
    var pick = first === "Dub" ? this.signsSongsSubtitle(raw) : this.fullEnglishSubtitle(raw);
    if (!pick && first === "Dub") pick = await this.discoverSignsSongs(raw, headers);
    return pick ? [{ file: pick.url, label: pick.label || "English" }] : [];
  }

  // One episode, resolved once from the first embed that yields a download token. The
  // site hands out v=2 player links, whose playlist URL carries no token (1Anime found the
  // same), so the older v=1 player of the same video is asked first and the link as given
  // only if that fails.
  async sharedStream(playerUrls) {
    var tries = [];
    for (var i = 0; i < playerUrls.length; i++) {
      var u = playerUrls[i];
      var v1 = /[?&]v=\d+/.test(u) ? u.replace(/([?&]v=)\d+/, "$11") : u + (u.indexOf("?") < 0 ? "?" : "&") + "v=1";
      if (tries.indexOf(v1) < 0) tries.push(v1);
      if (tries.indexOf(u) < 0) tries.push(u);
    }
    var errors = [];
    for (var t = 0; t < tries.length; t++) {
      try {
        return { data: await this.flixEmbed(tries[t]), errors: errors };
      } catch (e) {
        errors.push((e && e.message ? e.message : String(e)));
      }
    }
    return { data: null, errors: errors };
  }

  mirrorUrl(dl, server) {
    var host = FX_SERVER_HOSTS[server];
    return host ? dl.replace(/^(https?:\/\/)fetch\d+\./, "$1" + host + ".") : dl;
  }

  // The picker bases for the ticked servers, all from one resolved embed.
  async serverBases(data, servers) {
    // The CDN wants just a Referer. No User-Agent: it does not check it, and mpv splits its
    // header list on commas, which a browser UA ("KHTML, like Gecko") would break.
    var headers = { "Referer": "https://flixcloud.cc/" };
    var self = this;

    // The tokenised link is good for 6 hours and the CDN re-signs it on every request, so
    // it is what plays and what a queued or retried download uses. It is dead 15 minutes
    // after this direct file link is issued (404, mid-file ranges included) - reopen the
    // episode if a very long session outlives that.
    var info = (await this.masterInfo(data.master, headers, data.pk)) || { res: "", audio: null };

    return servers.map(function (s, i) {
      return {
        server: s,
        dl: self.mirrorUrl(data.dl, s),
        res: info.res,
        audio: info.audio,
        headers: headers,
        pk: data.pk,
        rawSubs: data.subtitles || [],
        subs: [],
      };
    });
  }

  // Turns one server's base into picker entries.
  //
  // Sub is the plain file: its first audio track is the Japanese original.
  //
  // Dub, when the English audio could be confirmed (audioBody), is the same file with the
  // site's separate English audio placed FIRST: an mpv EDL of two stream sets, English
  // audio then the MKV. The tracks are then English (1, the default: the first audio track
  // wins when no language is preferred), Japanese (2), the file's own English (3), and every
  // embedded subtitle exactly as in the plain file. Mangayomi remembers the last-used track
  // by ID and re-applies it when another entry is picked, so ID 1 meaning "this entry's
  // language" in both entries is what lets switching Sub <-> Dub in the player change the
  // audio. When it could not be confirmed, Dub is just the plain file again.
  //
  // originalUrl is what the app plays on the first open of a fresh player screen (url only
  // after a switch), so for the EDL entry both fields are the EDL. It is not downloadable
  // (the downloader fetches url and gates on originalUrl ending in a video extension), so
  // when no plain entry is listed (Dub only) a plain "Dub (file)" entry is added for
  // downloads, and as a fallback should the EDL misbehave on a device.
  //
  // Plain Sub and Dub share one url/originalUrl - same file - but the app's own JS bridge
  // (eval/javascript/service.dart getVideoList()) deduplicates the RAW list by that
  // (url, originalUrl) pair alone, before it ever looks at quality: two identical pairs
  // collapse into one, silently - confirmed live, v0.1.5 lost the second entry per server
  // that way. A URL fragment ("#sub"/"#dub") makes each pair unique without changing what
  // gets requested: fragments are stripped by every HTTP client before the request line is
  // built, so the network call, the CDN's signature check, and Uri.path (what the
  // downloader's extension check reads) are all untouched.
  entriesFor(base, kinds, audioBody) {
    var label = base.server + (base.res ? " " + base.res : "");
    var self = this;
    function plain(kind, tag, name) {
      return {
        url: base.dl + tag,
        // What the app plays first on a fresh player screen, so it must open: the same link.
        // The gateway ignores the extra parameter (as ReAnime found on fetch8/9/10); the
        // resolved *.spacedl.top file it redirects to answered 429 when opened directly.
        originalUrl: base.dl + "&x=.mkv" + tag,
        quality: label + " · " + name,
        headers: base.headers,
        subtitles: base.subs,
      };
    }
    var out = [];
    for (var i = 0; i < kinds.length; i++) {
      var kind = kinds[i];
      if (kind === "Dub" && !audioBody && this._why) {
        out.push(plain(kind, "#dub", "Dub (Japanese audio: " + this._why + ")"));
        continue;
      }
      if (kind === "Dub" && audioBody) {
        var edl = "edl://!new_stream;" + audioBody + ";!new_stream;%" + base.dl.length + "%" + base.dl;
        out.push({
          url: edl,
          originalUrl: edl,
          quality: label + " · Dub" + (kinds[0] === "Dub" && !(base.subs || []).length ? " (no Signs & Songs found)" : ""),
          headers: base.headers,
          subtitles: base.subs,
        });
      } else {
        out.push(plain(kind, "#" + kind.toLowerCase(), kind));
      }
    }
    if (audioBody && kinds.indexOf("Sub") < 0) out.push(plain("Dub", "#dubfile", "Dub (file)"));
    return out;
  }

  async getVideoList(url) {
    var parts = String(url).split("|");
    var anilistId = parts[0];
    var episode = parts[1];
    var flags = parts[2] || "11";
    if (!/^\d+$/.test(anilistId) || !episode) {
      throw new Error("AllWish moved to anirex.to and this episode points at the old site. Open the anime again from search.");
    }

    var hasSub = flags.charAt(0) !== "0", hasDub = flags.charAt(1) !== "0";
    var kinds = this.leadKinds(this.entryKinds(hasSub, hasDub, this.audioPref()),
      parts[3] || (hasSub && hasDub && this.splitEpisodes() ? "s" : ""));
    if (!kinds.length) return [];

    var watch = await this.api("/v1/watch/" + anilistId + "/" + encodeURIComponent(episode));
    var players = [];
    var servers = watch.servers || [];
    for (var p = 0; p < servers.length; p++) if (servers[p] && servers[p].player_url) players.push(servers[p].player_url);
    if (!players.length) throw new Error("AllWish lists no server for this episode yet.");

    var shared = await this.sharedStream(players);
    if (!shared.data) {
      // Throw rather than return []: the player then shows the reason with a Retry button.
      throw new Error("AllWish has no playable stream for this episode (" + shared.errors.join("; ") + ")");
    }

    // Hand the player a file that is ready, never one still being built. All mirrors serve
    // the same build, so one wait covers every server entry. The next episode is prepared
    // during the wait and its build is started only after this one is done (building both at
    // once slowed ReAnime's current episode by ~5 s).
    var headers = { "Referer": "https://flixcloud.cc/" };
    var next = this.prefetchEnabled() ? this.nextEpisodeLink(anilistId, episode) : null;
    var stillBuilding = await this.waitUntilBuilt(this.mirrorUrl(shared.data.dl, this.enabledServers()[0]), headers, next);
    if (stillBuilding) throw new Error("AllWish is still preparing this episode's file. Tap Retry in a few seconds.");
    var nextDl = next ? await next : null;
    var basesJob = this.serverBases(shared.data, this.enabledServers());
    var bases = (await Promise.all([basesJob, nextDl ? this.isBuilding(nextDl, headers) : null]))[0];
    var subs = await this.defaultSubtitles(bases[0].rawSubs, kinds[0], bases[0].headers);
    for (var q = 0; q < bases.length; q++) bases[q].subs = subs;

    // English audio is a track inside the file (the player's audio menu). The Dub entry used
    // to preselect it with an EDL over the CDN's raw segments, which the CDN stopped serving
    // on 2026-12-08, so Dub is the plain file now.
    var audioBody = null;
    this._why = "";
    var videos = [];
    for (var e = 0; e < bases.length; e++) videos = videos.concat(this.entriesFor(bases[e], kinds, audioBody));
    return videos;
  }

  // ── Filters & preferences ─────────────────────────────────────────────────

  getFilterList() {
    var select = function (name, table) {
      return {
        type_name: "SelectFilter", name: name, state: 0,
        values: table.map(function (o) { return { type_name: "SelectOption", name: o[0], value: o[1] }; }),
      };
    };
    return [
      select("Sort", AW_SORTS),
      { type_name: "GroupFilter", name: "Genres",
        state: AW_GENRES.map(function (g) { return { type_name: "CheckBox", name: g, value: g }; }) },
      select("Format", AW_FORMATS),
      select("Status", AW_STATUSES),
      select("Season", AW_SEASONS),
      { type_name: "TextFilter", name: "Year (e.g. 2024)", state: "" },
      select("Country", AW_COUNTRIES),
    ];
  }

  getSourcePreferences() {
    return [
      {
        key: "allwish_pref_audio",
        listPreference: {
          title: "Preferred audio",
          summary: "Sub and Dub both show up in the player's quality list; this orders them (Mangayomi plays whichever is first), picks the default subtitle (Sub first: full English dialogue; Dub first: English signs & songs when there is one) and, for the -only options, hides episodes missing that version.",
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
      {
        key: "allwish_pref_split",
        checkBoxPreference: {
          title: "Sub and Dub as separate episodes",
          summary: "Lists every episode that has both twice, once per version, each opening with its own audio and subtitle. Mangayomi keeps your last audio and subtitle choice when you switch between Sub and Dub inside the player, so this is the reliable way to get those defaults. Refresh the anime after changing it.",
          value: false,
        },
      },
      {
        key: "allwish_pref_prefetch",
        checkBoxPreference: {
          title: "Prepare the next episode",
          summary: "The site builds each episode's file the first time it is opened, which takes about 25 seconds. With this on, opening an episode also starts the next one's, so it plays straight away.",
          value: true,
        },
      },
    ];
  }
}
