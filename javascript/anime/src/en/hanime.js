const mangayomiSources = [
  {
    "name": "Hanime",
    "id": 2038146591,
    "lang": "en",
    "baseUrl": "https://hanime.tv",
    "iconUrl": "https://hanime-cdn.com/images/logo-100.png",
    "typeSource": "single",
    "itemType": 1,
    "version": "0.1.0",
    "pkgPath": "anime/src/en/hanime.js",
    "isManga": false,
    "isNsfw": true,
    "hasCloudflare": false,
    "isFullData": false,
    "appMinVerReq": "0.5.0",
    "sourceCodeUrl": "https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/refs/heads/main/javascript/anime/src/en/hanime.js",
    "dateFormat": "",
    "dateFormatLocale": "",
    "additionalParams": "",
    "sourceCodeLanguage": 1,
    "notes": "",
  },
];

// How hanime.tv works (read from its own JS, confirmed against live traffic):
//  * Browsing and search are client-side on the site. One cached JSON catalog of every video is
//    downloaded from guest.freeanimehentai.net (no auth) and searched locally; so is this.
//  * Streams need a short handshake. Every API call carries x-signature = sha256 of
//    "<t>,Xkdi29,<origin>,mn2,<t>" with x-time = t (the site computes it in a WebAssembly module),
//    plus an x-csrf-token from ct.hanime.tv. The handshake body is an AES-256-GCM token and the
//    reply carries the HLS sources AES-GCM-encrypted in its x-token header.
//  * Mangayomi runs extensions in QuickJS (no WebCrypto), so SHA-256 and AES-GCM are written out
//    below and were checked byte-for-byte against Node's crypto.

var HTV_CRYPTO = (function () {
  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
        c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function utf8Decode(b) {
    var s = "";
    for (var i = 0; i < b.length; ) {
      var c = b[i++];
      if (c >= 0xf0) c = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
      else if (c >= 0xe0) c = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
      else if (c >= 0xc0) c = ((c & 31) << 6) | (b[i++] & 63);
      if (c >= 0x10000) {
        c -= 0x10000;
        s += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023));
      } else s += String.fromCharCode(c);
    }
    return s;
  }

  function sha256(msg) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = msg.length;
    var total = (((l + 8) >> 6) + 1) << 6;
    var b = new Array(total);
    for (var i = 0; i < total; i++) b[i] = i < l ? msg[i] : 0;
    b[l] = 0x80;
    var bitLen = l * 8;
    for (i = 0; i < 4; i++) b[total - 1 - i] = (bitLen >>> (8 * i)) & 0xff;
    var w = new Array(64);
    for (var off = 0; off < total; off += 64) {
      for (i = 0; i < 16; i++) {
        w[i] = (b[off + 4 * i] << 24) | (b[off + 4 * i + 1] << 16) | (b[off + 4 * i + 2] << 8) | b[off + 4 * i + 3];
      }
      for (i = 16; i < 64; i++) {
        var x = w[i - 15], s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var y = w[i - 2], s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = h[0], bb = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var t2 = (S0 + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + bb) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var out = [];
    for (i = 0; i < 8; i++) out.push((h[i] >>> 24) & 255, (h[i] >>> 16) & 255, (h[i] >>> 8) & 255, h[i] & 255);
    return out;
  }

  function hex(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    return s;
  }

  // ── AES-256 (encrypt direction only; GCM never needs the inverse cipher) ──
  var SBOX = new Array(256);
  (function () {
    var p = 1, q = 1;
    do {
      p = (p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0)) & 0xff;
      q ^= (q << 1) & 0xff; q ^= (q << 2) & 0xff; q ^= (q << 4) & 0xff;
      if (q & 0x80) q ^= 0x09;
      var r = function (v, n) { return ((v << n) | (v >> (8 - n))) & 0xff; };
      SBOX[p] = (q ^ r(q, 1) ^ r(q, 2) ^ r(q, 3) ^ r(q, 4) ^ 0x63) & 0xff;
    } while (p !== 1);
    SBOX[0] = 0x63;
  })();

  function xtime(v) { return ((v << 1) ^ (v & 0x80 ? 0x1b : 0)) & 0xff; }

  function expandKey(key) {
    var Nk = 8, Nr = 14, total = 4 * (Nr + 1);
    var w = new Array(total * 4);
    for (var i = 0; i < 32; i++) w[i] = key[i];
    var rcon = 1;
    for (i = Nk; i < total; i++) {
      var t = [w[(i - 1) * 4], w[(i - 1) * 4 + 1], w[(i - 1) * 4 + 2], w[(i - 1) * 4 + 3]];
      if (i % Nk === 0) {
        t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
        rcon = xtime(rcon);
      } else if (i % Nk === 4) {
        t = [SBOX[t[0]], SBOX[t[1]], SBOX[t[2]], SBOX[t[3]]];
      }
      for (var j = 0; j < 4; j++) w[i * 4 + j] = w[(i - Nk) * 4 + j] ^ t[j];
    }
    return w;
  }

  function encryptBlock(inp, w) {
    var s = new Array(16), i, r;
    for (i = 0; i < 16; i++) s[i] = inp[i] ^ w[i];
    for (r = 1; r <= 14; r++) {
      for (i = 0; i < 16; i++) s[i] = SBOX[s[i]];
      // ShiftRows (state is column-major)
      var t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
      t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
      t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
      if (r < 14) {
        for (var c = 0; c < 16; c += 4) {
          var a0 = s[c], a1 = s[c + 1], a2 = s[c + 2], a3 = s[c + 3];
          var all = a0 ^ a1 ^ a2 ^ a3;
          s[c] = a0 ^ all ^ xtime(a0 ^ a1);
          s[c + 1] = a1 ^ all ^ xtime(a1 ^ a2);
          s[c + 2] = a2 ^ all ^ xtime(a2 ^ a3);
          s[c + 3] = a3 ^ all ^ xtime(a3 ^ a0);
        }
      }
      for (i = 0; i < 16; i++) s[i] ^= w[r * 16 + i];
    }
    return s;
  }

  // ── GCM ──
  function words(b16) {
    return [
      ((b16[0] << 24) | (b16[1] << 16) | (b16[2] << 8) | b16[3]) | 0,
      ((b16[4] << 24) | (b16[5] << 16) | (b16[6] << 8) | b16[7]) | 0,
      ((b16[8] << 24) | (b16[9] << 16) | (b16[10] << 8) | b16[11]) | 0,
      ((b16[12] << 24) | (b16[13] << 16) | (b16[14] << 8) | b16[15]) | 0,
    ];
  }

  function gmul(X, H) {
    var Z0 = 0, Z1 = 0, Z2 = 0, Z3 = 0;
    var V0 = H[0], V1 = H[1], V2 = H[2], V3 = H[3];
    for (var i = 0; i < 128; i++) {
      if ((X[i >> 5] >>> (31 - (i & 31))) & 1) { Z0 ^= V0; Z1 ^= V1; Z2 ^= V2; Z3 ^= V3; }
      var lsb = V3 & 1;
      V3 = (V3 >>> 1) | (V2 << 31);
      V2 = (V2 >>> 1) | (V1 << 31);
      V1 = (V1 >>> 1) | (V0 << 31);
      V0 = V0 >>> 1;
      if (lsb) V0 ^= 0xe1000000;
    }
    return [Z0 | 0, Z1 | 0, Z2 | 0, Z3 | 0];
  }

  function ghash(H, aad, ct) {
    var Y = [0, 0, 0, 0];
    var feed = function (data) {
      for (var o = 0; o < data.length; o += 16) {
        var blk = new Array(16);
        for (var i = 0; i < 16; i++) blk[i] = o + i < data.length ? data[o + i] : 0;
        var x = words(blk);
        Y = gmul([Y[0] ^ x[0], Y[1] ^ x[1], Y[2] ^ x[2], Y[3] ^ x[3]], H);
      }
    };
    feed(aad);
    feed(ct);
    var lenBlk = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var ab = aad.length * 8, cb = ct.length * 8;
    for (var i = 0; i < 4; i++) { lenBlk[7 - i] = (ab >>> (8 * i)) & 255; lenBlk[15 - i] = (cb >>> (8 * i)) & 255; }
    var x2 = words(lenBlk);
    Y = gmul([Y[0] ^ x2[0], Y[1] ^ x2[1], Y[2] ^ x2[2], Y[3] ^ x2[3]], H);
    var out = [];
    for (i = 0; i < 4; i++) out.push((Y[i] >>> 24) & 255, (Y[i] >>> 16) & 255, (Y[i] >>> 8) & 255, Y[i] & 255);
    return out;
  }

  // 12-byte IV, 128-bit tag. Returns {ct, tag}; for decrypt returns the plaintext bytes or null.
  function gcm(key, iv, aad, data, decrypting) {
    var w = expandKey(key);
    var H = words(encryptBlock([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], w));
    var ctrBlock = function (n) {
      var b = iv.slice(0, 12);
      b.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
      return b;
    };
    var xorStream = function (input) {
      var out = new Array(input.length);
      for (var o = 0, n = 2; o < input.length; o += 16, n++) {
        var ks = encryptBlock(ctrBlock(n), w);
        for (var i = 0; i < 16 && o + i < input.length; i++) out[o + i] = input[o + i] ^ ks[i];
      }
      return out;
    };
    var j0 = encryptBlock(ctrBlock(1), w);
    if (!decrypting) {
      var ct = xorStream(data);
      var gh = ghash(H, aad, ct);
      var tag = [];
      for (var i = 0; i < 16; i++) tag.push(gh[i] ^ j0[i]);
      return { ct: ct, tag: tag };
    }
    var cipher = data.ct;
    var g2 = ghash(H, aad, cipher);
    var diff = 0;
    for (i = 0; i < 16; i++) diff |= (g2[i] ^ j0[i]) ^ data.tag[i];
    if (diff !== 0) return null;
    return xorStream(cipher);
  }

  // ── base64url ──
  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  function b64uEnc(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i += 3) {
      var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
      if (i + 1 < bytes.length) s += B64[(n >> 6) & 63];
      if (i + 2 < bytes.length) s += B64[n & 63];
    }
    return s;
  }
  function b64uDec(str) {
    var s = String(str || "").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    var out = [], acc = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var v = B64.indexOf(s[i]);
      if (v < 0) continue;
      acc = (acc << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); acc &= (1 << bits) - 1; }
    }
    return out;
  }

  // The site's "insecure handshake" envelope: a fixed key and AAD, nothing per-user.
  var KEY = sha256(utf8("htv-insecure-handshake-v1"));
  var AAD = utf8("htv-insecure-v1");

  function seal(obj) {
    var iv = [];
    for (var i = 0; i < 12; i++) iv.push(Math.floor(Math.random() * 256));
    var r = gcm(KEY, iv, AAD, utf8(JSON.stringify(obj)), false);
    var env = { v: 1, alg: "AES-256-GCM", iv: b64uEnc(iv), tag: b64uEnc(r.tag), data: b64uEnc(r.ct) };
    return b64uEnc(utf8(JSON.stringify(env)));
  }

  function open(token) {
    var env = JSON.parse(utf8Decode(b64uDec(token)));
    var pt = gcm(KEY, b64uDec(env.iv), AAD, { ct: b64uDec(env.data), tag: b64uDec(env.tag) }, true);
    return pt ? utf8Decode(pt) : null;
  }

  return {
    sha256Hex: function (str) { return hex(sha256(utf8(str))); },
    seal: seal,
    open: open,
    _gcm: gcm, _utf8: utf8, _b64uEnc: b64uEnc, _b64uDec: b64uDec, _KEY: KEY,
  };
})();

// Every tag the catalog uses (checked against the live catalog on 2026-12-03).
const TAGS = ["3d", "ahegao", "anal", "bdsm", "big boobs", "blow job", "bondage", "boob job", "censored", "comedy", "cosplay", "creampie", "dark skin", "facial", "fantasy", "filmed", "foot job", "futanari", "gangbang", "glasses", "hand job", "harem", "hd", "horror", "incest", "inflation", "lactation", "maid", "masturbation", "milf", "mind break", "mind control", "monster", "nekomimi", "ntr", "nurse", "orgy", "plot", "pov", "pregnant", "public sex", "rimjob", "scat", "school girl", "softcore", "swimsuit", "teacher", "tentacle", "threesome", "toys", "trap", "tsundere", "ugly bastard", "uncensored", "vanilla", "virgin", "watersports", "x-ray", "yaoi", "yuri"];

const HTV_PAGE_SIZE = 24;
const HTV_CATALOG_URL = "https://guest.freeanimehentai.net/api/v11/search_hvs";
const HTV_CSRF_URL = "https://ct.hanime.tv/csrf-token";
const HTV_HANDSHAKE_URL = "https://auth.hanime.tv/api/v11/handshake";
const HTV_ORIGIN = "https://hanime.tv";

// The catalog is ~1 MB (served gzip, cached an hour at the edge), so keep it for the session.
var HTV_CATALOG = null;
var HTV_CATALOG_AT = 0;
var HTV_CSRF = null;
var HTV_CSRF_EXP = 0;

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
  }

  get ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36";
  }

  // The app calls getHeaders(url) as a method for every cover image, so this
  // must stay a method, not a getter.
  getHeaders(url) {
    return { "User-Agent": this.ua, "Referer": HTV_ORIGIN + "/" };
  }

  get supportsLatest() {
    return true;
  }

  pref(key, fallback) {
    try {
      var v = new SharedPreferences().get(key);
      return v === undefined || v === null || v === "" ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  // ── Catalog ─────────────────────────────────────────────────────────────────

  async catalog() {
    var now = Date.now();
    if (HTV_CATALOG && now - HTV_CATALOG_AT < 3600 * 1000) return HTV_CATALOG;
    var res = await this.client.get(HTV_CATALOG_URL, {
      "User-Agent": this.ua,
      "Accept": "application/json",
      // gzip only: the server would otherwise answer zstd, which the app's client may not decode.
      "Accept-Encoding": "gzip",
      "Origin": HTV_ORIGIN,
      "Referer": HTV_ORIGIN + "/",
    });
    var data = JSON.parse(res.body || "{}");
    var rows = Array.isArray(data) ? data : (data.data || data.hits || []);
    if (!rows.length) {
      if (HTV_CATALOG) return HTV_CATALOG; // stale beats nothing
      throw new Error("Hanime catalog was empty (HTTP " + res.statusCode + ")");
    }
    HTV_CATALOG = rows;
    HTV_CATALOG_AT = now;
    return rows;
  }

  _decodeHtml(s) {
    return (s || "")
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&#0*34;|&quot;/g, '"')
      .replace(/&#0*38;|&amp;/g, "&")
      .replace(/&#0*60;|&lt;/g, "<")
      .replace(/&#0*62;|&gt;/g, ">")
      .replace(/&nbsp;/g, " ")
      .replace(/&#(\d+);/g, function (_m, n) { return String.fromCharCode(parseInt(n, 10)); });
  }

  _strip(s) {
    return this._decodeHtml((s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]*>/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim());
  }

  _sorter(key) {
    var num = function (f) { return function (a, b) { return (b[f] || 0) - (a[f] || 0); }; };
    switch (key) {
      case "likes": return num("likes");
      case "created": return num("created_at_unix");
      case "released": return num("released_at_unix");
      case "oldest": return function (a, b) { return (a.released_at_unix || 0) - (b.released_at_unix || 0); };
      case "name": return function (a, b) { return String(a.name).toLowerCase() < String(b.name).toLowerCase() ? -1 : 1; };
      default: return num("views");
    }
  }

  async browse(page, query, tag, sort) {
    var rows = await this.catalog();
    var list = rows;
    if (tag) {
      list = list.filter(function (r) { return Array.isArray(r.tags) && r.tags.indexOf(tag) !== -1; });
    }
    var q = (query || "").trim().toLowerCase();
    if (q) {
      var words = q.split(/\s+/);
      var scored = [];
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        var name = String(r.name || "").toLowerCase();
        var hay = name + " " + String(r.search_titles || "").toLowerCase();
        var ok = true;
        for (var w = 0; w < words.length; w++) if (hay.indexOf(words[w]) === -1) { ok = false; break; }
        if (!ok) continue;
        scored.push({ r: r, s: name.indexOf(q) === 0 ? 0 : (name.indexOf(q) !== -1 ? 1 : 2) });
      }
      var by = this._sorter(sort || "views");
      scored.sort(function (a, b) { return a.s - b.s || by(a.r, b.r); });
      list = scored.map(function (x) { return x.r; });
    } else {
      list = list.slice().sort(this._sorter(sort || "views"));
    }
    var p = Math.max(1, parseInt(page, 10) || 1); // some clients start paging at 0
    var start = (p - 1) * HTV_PAGE_SIZE;
    var slice = list.slice(start, start + HTV_PAGE_SIZE);
    return {
      list: slice.map(function (r) { return { name: r.name, link: r.slug, imageUrl: r.cover_url || r.poster_url || "" }; }),
      hasNextPage: start + HTV_PAGE_SIZE < list.length,
    };
  }

  async getPopular(page) {
    return await this.browse(page, "", "", "views");
  }

  async getLatestUpdates(page) {
    return await this.browse(page, "", "", "created");
  }

  // Filter positions follow getFilterList(): 0 Sort, 1 Tag.
  async search(query, page, filters) {
    var f = filters || [];
    var pick = function (i) {
      var x = f[i];
      if (!x || !x.values || typeof x.state !== "number") return "";
      var o = x.values[x.state];
      return o ? o.value : "";
    };
    return await this.browse(page, query, pick(1), pick(0) || "views");
  }

  // ── Detail ──────────────────────────────────────────────────────────────────

  async getDetail(url) {
    var slug = String(url || "").replace(/^https?:\/\/[^\/]+/, "").replace(/^\/?(videos\/hentai\/)?/, "").replace(/[?#].*$/, "");
    var rows = await this.catalog();
    var rec = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].slug === slug) { rec = rows[i]; break; }
    if (!rec) throw new Error("Video not found in the Hanime catalog: " + slug);

    // Multi-part releases are separate catalog entries named "<title>-1", "<title>-2", ...
    var base = slug.replace(/-\d+$/, "");
    var sibs = rows.filter(function (r) {
      return r.brand_id === rec.brand_id && String(r.slug).replace(/-\d+$/, "") === base;
    });
    if (!sibs.length) sibs = [rec];
    var numOf = function (r) { var m = /-(\d+)$/.exec(r.slug); return m ? parseInt(m[1], 10) : 0; };
    sibs.sort(function (a, b) { return numOf(b) - numOf(a) || (b.released_at_unix || 0) - (a.released_at_unix || 0); });

    var chapters = sibs.map(function (r) {
      var n = numOf(r);
      var ts = (r.released_at_unix || r.created_at_unix || 0) * 1000;
      return {
        name: sibs.length > 1 ? "Episode " + (n || 1) : "Watch",
        url: r.slug,
        dateUpload: ts ? String(ts) : "",
        scanlator: r.name,
      };
    });

    var tags = Array.isArray(rec.tags) ? rec.tags.map(function (t) { return t.replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }) : [];
    return {
      name: sibs.length > 1 ? String(rec.name).replace(/\s+\d+$/, "") : rec.name,
      imageUrl: rec.poster_url || rec.cover_url || "",
      description: this._strip(rec.description),
      author: rec.brand || "",
      genre: tags,
      status: 1,
      link: HTV_ORIGIN + "/videos/hentai/" + slug,
      chapters: chapters,
    };
  }

  // ── Streams ─────────────────────────────────────────────────────────────────

  // x-signature is the same value the site's WebAssembly module computes.
  signedHeaders(csrf) {
    var t = Math.floor(Date.now() / 1000);
    var h = {
      "User-Agent": this.ua,
      "Content-Type": "application/json",
      "Accept": "application/json",
      "Origin": HTV_ORIGIN,
      "Referer": HTV_ORIGIN + "/",
      "x-signature-version": "web2",
      "x-time": String(t),
      "x-signature": HTV_CRYPTO.sha256Hex(t + ",Xkdi29," + HTV_ORIGIN + ",mn2," + t),
    };
    if (csrf) h["x-csrf-token"] = csrf;
    return h;
  }

  async csrfToken(force) {
    var now = Math.floor(Date.now() / 1000);
    if (!force && HTV_CSRF && now < HTV_CSRF_EXP - 60) return HTV_CSRF;
    var res = await this.client.get(HTV_CSRF_URL, this.signedHeaders(""));
    var d = JSON.parse(res.body || "{}");
    if (!d.csrf_token) throw new Error("Hanime CSRF token request failed (HTTP " + res.statusCode + ")");
    HTV_CSRF = d.csrf_token;
    HTV_CSRF_EXP = d.csrf_token_expires_at || now + 3600;
    return HTV_CSRF;
  }

  _header(res, name) {
    var hs = (res && res.headers) || {};
    var want = name.toLowerCase();
    for (var k in hs) if (String(k).toLowerCase() === want) return hs[k];
    return "";
  }

  async handshake(slug) {
    for (var attempt = 0; attempt < 2; attempt++) {
      var csrf = await this.csrfToken(attempt > 0);
      var token = HTV_CRYPTO.seal({
        timestamp_unix: Math.floor(Date.now() / 1000),
        directive: "htv_player_handshake",
        slug: slug,
      });
      var res = await this.client.post(HTV_HANDSHAKE_URL, this.signedHeaders(csrf), { token: token });
      if (res.statusCode === 200) {
        var xt = this._header(res, "x-token");
        if (!xt) return null;
        var plain = HTV_CRYPTO.open(String(xt));
        return plain ? JSON.parse(plain) : null;
      }
      // A stale CSRF token is the usual 4xx; fetch a fresh one and try once more.
    }
    return null;
  }

  async getVideoList(url) {
    var slug = String(url || "").replace(/^https?:\/\/[^\/]+/, "").replace(/^\/?(videos\/hentai\/)?/, "").replace(/[?#].*$/, "");
    var data = await this.handshake(slug);
    if (!data || !Array.isArray(data.sources)) return [];

    var preferred = parseInt(this.pref("hanime_pref_quality", "720"), 10) || 720;
    var items = [];
    for (var i = 0; i < data.sources.length; i++) {
      var s = data.sources[i];
      // The site pads the list with an empty 1080p "promotion" entry when 1080p is premium-only.
      if (!s || !s.src || s.kind === "promotion") continue;
      var full = s.src.indexOf("http") === 0 ? s.src : HTV_ORIGIN + s.src;
      items.push({ url: full, height: s.height || 0, label: s.label || (s.height ? s.height + "p" : "Auto") });
    }
    items.sort(function (a, b) {
      var da = a.height === preferred ? -1 : 0;
      var db = b.height === preferred ? -1 : 0;
      if (da !== db) return da - db;
      return b.height - a.height;
    });

    var headers = { "User-Agent": this.ua, "Referer": HTV_ORIGIN + "/", "Origin": HTV_ORIGIN };
    return items.map(function (it) {
      return {
        url: it.url,
        // Only the downloader looks at this (path must end in .m3u8); it is never requested.
        originalUrl: it.url + "/index.m3u8",
        quality: it.label,
        headers: headers,
        subtitles: [],
      };
    });
  }

  // ── Filters & settings ──────────────────────────────────────────────────────

  getFilterList() {
    var opt = function (name, value) { return { type_name: "SelectOption", name: name, value: value }; };
    var tags = [opt("All", "")];
    for (var i = 0; i < TAGS.length; i++) tags.push(opt(TAGS[i].replace(/\b\w/g, function (c) { return c.toUpperCase(); }), TAGS[i]));
    return [
      {
        type_name: "SelectFilter", name: "Sort", state: 0,
        values: [opt("Most viewed", "views"), opt("Most liked", "likes"), opt("Newest upload", "created"),
                 opt("Newest release", "released"), opt("Oldest release", "oldest"), opt("A-Z", "name")],
      },
      { type_name: "SelectFilter", name: "Tag", state: 0, values: tags },
    ];
  }

  getSourcePreferences() {
    return [
      {
        key: "hanime_pref_quality",
        listPreference: {
          title: "Preferred quality",
          summary: "Listed first. 1080p is premium-only on the site, so it is not offered.",
          valueIndex: 0,
          entries: ["720p", "480p", "360p"],
          entryValues: ["720", "480", "360"],
        },
      },
    ];
  }
}
