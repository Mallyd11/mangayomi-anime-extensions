const mangayomiSources = [
  {
    "name": "AnimeRoute",
    "id": 482917356,
    "lang": "en",
    "baseUrl": "https://animeroute.site",
    "iconUrl": "https://animeroute.site/brand/animeroute-logo.png",
    "typeSource": "single",
    "itemType": 1,
    "version": "0.3.3",
    "pkgPath": "anime/src/en/animeroute.js",
    "isManga": false,
    "isNsfw": false,
    "hasCloudflare": false,
    "isFullData": false,
    "appMinVerReq": "0.5.0",
    "sourceCodeUrl": "https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/refs/heads/main/javascript/anime/src/en/animeroute.js",
    "dateFormat": "",
    "dateFormatLocale": "",
    "additionalParams": "",
    "sourceCodeLanguage": 1,
    "notes": "",
  },
];

// animeroute.site is a React front end over AniList. Its own API is small:
//   GET /api/anime/{anilistId}/servers?id&ep&title&type=sub|dub
//     -> {servers:[{name,url,isEmbed,probeStatus}], totalEpisodes, skipData}
// and the servers it hands back are third-party embeds (vidlink.pro, vidtube.site,
// megaplay.buzz, gogoanime.me.uk, vidnest.fun). The catalogue and episode list come
// from AniList directly (same as the site); the streams come from the vidtube /
// megaplay embeds, decoded with the helpers ported from the AniKoto extension (the
// MegaPlay `enc` AES blob and signed CDN token). vidlink/gogoanime/vidnest are left out.

var MEGAPLAY_ENC_KEY = "i?LMTAx0Q6,:}50U";              // padded to 32 bytes
var MEGAPLAY_ENC_IV = "W0;27ToaUpl_P%'c";               // 16 bytes
var MEGAPLAY_CDN_SECRET = "MpCdnT0k3n!9f2K#xQ7vL5mR8wN1pY4s";
var MEGAPLAY_TOKEN_TTL = 21600;
var DEFAULT_PROXY = "http://localhost:8765";
var AR_BASE = "https://animeroute.site";

// VidLink encrypts the TMDB id in its API path with libsodium crypto_secretbox_easy
// (XSalsa20-Poly1305, an all-zero nonce, a fixed key shipped inside its fu.wasm). The
// message is the id as text + 4 zero bytes + a big-endian expiry (now + 120 s); the path
// segment is base64url(nonce + box). QuickJS has neither WebAssembly nor libsodium, so the
// cipher is the public-domain TweetNaCl code, checked byte-for-byte against the browser.
var VL_KEY = "c75136c5668bbfe65a7ecad431a745db68b5f381555b38d8f6c699449cf11fcd";
var VL_SECRETBOX = (function () {
var sigma = new Uint8Array([101, 120, 112, 97, 110, 100, 32, 51, 50, 45, 98, 121, 116, 101, 32, 107]);
var minusp = new Uint32Array([
  5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 252
]);
function L32(x, c) { return (x << c) | (x >>> (32 - c)); }

function ld32(x, i) {
  var u = x[i+3] & 0xff;
  u = (u<<8)|(x[i+2] & 0xff);
  u = (u<<8)|(x[i+1] & 0xff);
  return (u<<8)|(x[i+0] & 0xff);
}

function ld32(x, i) {
  var u = x[i+3] & 0xff;
  u = (u<<8)|(x[i+2] & 0xff);
  u = (u<<8)|(x[i+1] & 0xff);
  return (u<<8)|(x[i+0] & 0xff);
}

function st32(x, j, u) {
  var i;
  for (i = 0; i < 4; i++) { x[j+i] = u & 255; u >>>= 8; }
}

function core(out,inp,k,c,h) {
  var w = new Uint32Array(16), x = new Uint32Array(16),
      y = new Uint32Array(16), t = new Uint32Array(4);
  var i, j, m;

  for (i = 0; i < 4; i++) {
    x[5*i] = ld32(c, 4*i);
    x[1+i] = ld32(k, 4*i);
    x[6+i] = ld32(inp, 4*i);
    x[11+i] = ld32(k, 16+4*i);
  }

  for (i = 0; i < 16; i++) y[i] = x[i];

  for (i = 0; i < 20; i++) {
    for (j = 0; j < 4; j++) {
      for (m = 0; m < 4; m++) t[m] = x[(5*j+4*m)%16];
      t[1] ^= L32((t[0]+t[3])|0, 7);
      t[2] ^= L32((t[1]+t[0])|0, 9);
      t[3] ^= L32((t[2]+t[1])|0,13);
      t[0] ^= L32((t[3]+t[2])|0,18);
      for (m = 0; m < 4; m++) w[4*j+(j+m)%4] = t[m];
    }
    for (m = 0; m < 16; m++) x[m] = w[m];
  }

  if (h) {
    for (i = 0; i < 16; i++) x[i] = (x[i] + y[i]) | 0;
    for (i = 0; i < 4; i++) {
      x[5*i] = (x[5*i] - ld32(c, 4*i)) | 0;
      x[6+i] = (x[6+i] - ld32(inp, 4*i)) | 0;
    }
    for (i = 0; i < 4; i++) {
      st32(out,4*i,x[5*i]);
      st32(out,16+4*i,x[6+i]);
    }
  } else {
    for (i = 0; i < 16; i++) st32(out, 4 * i, (x[i] + y[i]) | 0);
  }
}

function crypto_core_salsa20(out,inp,k,c) {
  core(out,inp,k,c,false);
  return 0;
}

function crypto_core_hsalsa20(out,inp,k,c) {
  core(out,inp,k,c,true);
  return 0;
}

function crypto_stream_salsa20_xor(c,cpos,m,mpos,b,n,k) {
  var z = new Uint8Array(16), x = new Uint8Array(64);
  var u, i;
  if (!b) return 0;
  for (i = 0; i < 16; i++) z[i] = 0;
  for (i = 0; i < 8; i++) z[i] = n[i];
  while (b >= 64) {
    crypto_core_salsa20(x,z,k,sigma);
    for (i = 0; i < 64; i++) c[cpos+i] = (m?m[mpos+i]:0) ^ x[i];
    u = 1;
    for (i = 8; i < 16; i++) {
      u = u + (z[i] & 0xff) | 0;
      z[i] = u & 0xff;
      u >>>= 8;
    }
    b -= 64;
    cpos += 64;
    if (m) mpos += 64;
  }
  if (b > 0) {
    crypto_core_salsa20(x,z,k,sigma);
    for (i = 0; i < b; i++) c[cpos+i] = (m?m[mpos+i]:0) ^ x[i];
  }
  return 0;
}

function crypto_stream_xor(c,cpos,m,mpos,d,n,k) {
  var s = new Uint8Array(32);
  crypto_core_hsalsa20(s,n,k,sigma);
  return crypto_stream_salsa20_xor(c,cpos,m,mpos,d,n.subarray(16),s);
}

function add1305(h, c) {
  var j, u = 0;
  for (j = 0; j < 17; j++) {
    u = (u + ((h[j] + c[j]) | 0)) | 0;
    h[j] = u & 255;
    u >>>= 8;
  }
}

function crypto_onetimeauth(out, outpos, m, mpos, n, k) {
  var s, i, j, u;
  var x = new Uint32Array(17), r = new Uint32Array(17),
      h = new Uint32Array(17), c = new Uint32Array(17),
      g = new Uint32Array(17);
  for (j = 0; j < 17; j++) r[j]=h[j]=0;
  for (j = 0; j < 16; j++) r[j]=k[j];
  r[3]&=15;
  r[4]&=252;
  r[7]&=15;
  r[8]&=252;
  r[11]&=15;
  r[12]&=252;
  r[15]&=15;

  while (n > 0) {
    for (j = 0; j < 17; j++) c[j] = 0;
    for (j = 0; (j < 16) && (j < n); ++j) c[j] = m[mpos+j];
    c[j] = 1;
    mpos += j; n -= j;
    add1305(h,c);
    for (i = 0; i < 17; i++) {
      x[i] = 0;
      for (j = 0; j < 17; j++) x[i] = (x[i] + (h[j] * ((j <= i) ? r[i - j] : ((320 * r[i + 17 - j])|0))) | 0) | 0;
    }
    for (i = 0; i < 17; i++) h[i] = x[i];
    u = 0;
    for (j = 0; j < 16; j++) {
      u = (u + h[j]) | 0;
      h[j] = u & 255;
      u >>>= 8;
    }
    u = (u + h[16]) | 0; h[16] = u & 3;
    u = (5 * (u >>> 2)) | 0;
    for (j = 0; j < 16; j++) {
      u = (u + h[j]) | 0;
      h[j] = u & 255;
      u >>>= 8;
    }
    u = (u + h[16]) | 0; h[16] = u;
  }

  for (j = 0; j < 17; j++) g[j] = h[j];
  add1305(h,minusp);
  s = (-(h[16] >>> 7) | 0);
  for (j = 0; j < 17; j++) h[j] ^= s & (g[j] ^ h[j]);

  for (j = 0; j < 16; j++) c[j] = k[j + 16];
  c[16] = 0;
  add1305(h,c);
  for (j = 0; j < 16; j++) out[outpos+j] = h[j];
  return 0;
}

function crypto_secretbox(c,m,d,n,k) {
  var i;
  if (d < 32) return -1;
  crypto_stream_xor(c,0,m,0,d,n,k);
  crypto_onetimeauth(c, 16, c, 32, d - 32, c);
  for (i = 0; i < 16; i++) c[i] = 0;
  return 0;
}

  return function (msg, nonce, key) {
    var m = new Uint8Array(32 + msg.length);
    m.set(msg, 32);
    var c = new Uint8Array(m.length);
    crypto_secretbox(c, m, m.length, nonce, key);
    return c.subarray(16);
  };
})();

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
  }

  get ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36";
  }

  get supportsLatest() { return true; }

  pref(key) {
    try { return new SharedPreferences().get(key); } catch (e) { return null; }
  }

  // ── AniList GraphQL (the site's own catalogue source) ──────────────────────

  async anilist(query, vars) {
    try {
      var res = await this.client.post(
        "https://graphql.anilist.co",
        { "Content-Type": "application/json", "Accept": "application/json" },
        { query: query, variables: vars || {} }
      );
      if (!res || res.statusCode !== 200) return {};
      var d = JSON.parse(res.body);
      return (d && d.data) ? d.data : {};
    } catch (e) { return {}; }
  }

  preferredTitle(t) {
    if (!t) return "Unknown";
    var lang = this.pref("animeroute_lang") || "english";
    return t[lang] || t.english || t.romaji || t.native || "Unknown";
  }

  mediaToItem(m) {
    return {
      name: this.preferredTitle(m.title),
      link: AR_BASE + "/watch/" + m.id,
      imageUrl: (m.coverImage && m.coverImage.large) || "",
    };
  }

  async _page(cond, page, extraArgs, vars) {
    var n = page || 1;
    var v = vars || {};
    v.p = n;
    var q = "query($p:Int" + (extraArgs || "") + "){Page(page:$p,perPage:20){pageInfo{hasNextPage}media(type:ANIME,isAdult:false," + cond + "){id title{romaji english}coverImage{large}}}}";
    var d = await this.anilist(q, v);
    var pg = d.Page || {};
    var self = this;
    return { list: (pg.media || []).map(function (m) { return self.mediaToItem(m); }), hasNextPage: !!(pg.pageInfo && pg.pageInfo.hasNextPage) };
  }

  async getPopular(page) {
    try { return await this._page("sort:[POPULARITY_DESC]", page); } catch (e) { return { list: [], hasNextPage: false }; }
  }

  async getLatestUpdates(page) {
    try {
      var n = page || 1;
      var d = await this.anilist(
        "query($p:Int){Page(page:$p,perPage:40){pageInfo{hasNextPage}airingSchedules(notYetAired:false,sort:[TIME_DESC]){media{id isAdult title{romaji english}coverImage{large}}}}}",
        { p: n }
      );
      var pg = d.Page || {};
      var seen = {}, list = [];
      var sch = pg.airingSchedules || [];
      for (var i = 0; i < sch.length; i++) {
        var m = sch[i].media;
        if (m && !m.isAdult && !seen[m.id]) {
          seen[m.id] = true;
          list.push(this.mediaToItem(m));
          if (list.length >= 20) break;
        }
      }
      return { list: list, hasNextPage: !!(pg.pageInfo && pg.pageInfo.hasNextPage) };
    } catch (e) { return { list: [], hasNextPage: false }; }
  }

  async search(query, page, filters) {
    try {
      var conds = [], args = "", vars = {};
      if (query && query.length) { conds.push("search:$q"); args += ",$q:String"; vars.q = query; }
      else { conds.push("sort:[TRENDING_DESC]"); }
      if (filters && Array.isArray(filters)) {
        for (var fi = 0; fi < filters.length; fi++) {
          var f = filters[fi];
          if (f.type_name === "SelectFilter" && f.state > 0) {
            var v = f.values[f.state].value;
            if (!v) continue;
            if (f.name === "Season") { conds.push("season:$season"); args += ",$season:MediaSeason"; vars.season = v; }
            else if (f.name === "Format") { conds.push("format:$format"); args += ",$format:MediaFormat"; vars.format = v; }
            else if (f.name === "Status") { conds.push("status:$status"); args += ",$status:MediaStatus"; vars.status = v; }
            else if (f.name === "Year") { conds.push("seasonYear:$yr"); args += ",$yr:Int"; vars.yr = parseInt(v); }
            else if (f.name === "Sort" && !(query && query.length)) { conds[0] = "sort:[$sort]"; args += ",$sort:[MediaSort]"; vars.sort = [v]; }
          } else if (f.type_name === "GroupFilter") {
            var genres = [], gs = f.state || [];
            for (var gi = 0; gi < gs.length; gi++) if (gs[gi].state === true) genres.push(gs[gi].value);
            if (genres.length) { conds.push("genre_in:$genres"); args += ",$genres:[String]"; vars.genres = genres; }
          }
        }
      }
      return await this._page(conds.join(","), page, args, vars);
    } catch (e) { return { list: [], hasNextPage: false }; }
  }

  // ── Detail ─────────────────────────────────────────────────────────────────

  async getDetail(url) {
    var mm = String(url).match(/(\d+)\s*$/);
    var id = mm ? parseInt(mm[1], 10) : 0;
    if (!id) throw new Error("cannot parse AniList ID from: " + url);

    var d = await this.anilist(
      "{Media(id:" + id + ",type:ANIME){id title{romaji english native} coverImage{large extraLarge}" +
      " description status episodes nextAiringEpisode{episode} genres studios(isMain:true){nodes{name}}}}"
    );
    var m = d.Media || null;

    var statusMap = { RELEASING: 0, FINISHED: 1, NOT_YET_RELEASED: 4, CANCELLED: 3, HIATUS: 2 };
    var status = m && statusMap[m.status] !== undefined ? statusMap[m.status] : 5;

    var title = m ? this.preferredTitle(m.title) : "";
    var epCount = 0;
    if (m) {
      if (m.status === "RELEASING") {
        epCount = (m.nextAiringEpisode && m.nextAiringEpisode.episode > 1) ? m.nextAiringEpisode.episode - 1 : (m.episodes || 0);
      } else {
        epCount = m.episodes || 0;
      }
    }
    // AniList has no count for long-running or just-announced shows; ask the site.
    if (!epCount) {
      try {
        var r = await this.client.get(
          AR_BASE + "/api/anime/" + id + "/servers?id=" + id + "&ep=1&type=sub&title=" + encodeURIComponent(title),
          { "User-Agent": this.ua, "Accept": "application/json" }
        );
        var sd = JSON.parse(r.body);
        epCount = parseInt(sd.totalEpisodes, 10) || 0;
      } catch (e) {}
    }

    var chapters = [];
    for (var i = 1; i <= epCount; i++) {
      chapters.push({ name: "Episode " + i, url: id + "||" + i + "||" + title, isFiller: false });
    }
    if (!chapters.length) chapters.push({ name: "No episodes available", url: "n/a", isFiller: false });
    chapters.reverse();

    return {
      name: title || "Unknown",
      imageUrl: m && m.coverImage ? (m.coverImage.extraLarge || m.coverImage.large || "") : "",
      description: m && m.description ? m.description.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "") : "",
      genre: m && m.genres ? m.genres : [],
      author: m && m.studios && m.studios.nodes && m.studios.nodes.length ? m.studios.nodes[0].name : "",
      status: status,
      link: AR_BASE + "/watch/" + id,
      chapters: chapters,
    };
  }

  // ── Streams ────────────────────────────────────────────────────────────────

  async _servers(id, ep, title, type) {
    try {
      var res = await this.client.get(
        AR_BASE + "/api/anime/" + id + "/servers?id=" + id + "&ep=" + ep + "&type=" + type + "&title=" + encodeURIComponent(title || ""),
        { "User-Agent": this.ua, "Accept": "application/json", "Referer": AR_BASE + "/" }
      );
      var d = JSON.parse(res.body);
      return Array.isArray(d.servers) ? d.servers : [];
    } catch (e) { return []; }
  }

  _streamHeight(stream) {
    var m = String(stream && stream.quality || "").match(/^(\d+)p/);
    return m ? parseInt(m[1]) : 0;
  }

  _applyQuality(streams, qualityPref) {
    var wantH = parseInt(qualityPref) || 0;
    if (!wantH || streams.length < 2) return streams;
    var hit = [], rest = [];
    for (var i = 0; i < streams.length; i++) (this._streamHeight(streams[i]) === wantH ? hit : rest).push(streams[i]);
    return hit.concat(rest);
  }

  // ── VidLink (DASH, 480p HEVC) ──────────────────────────────────────────────

  _vlEnc(id) {
    var str = String(id), m = [];
    for (var i = 0; i < str.length; i++) m.push(str.charCodeAt(i) & 0xff);
    m.push(0, 0, 0, 0);
    var t = Math.floor(Date.now() / 1000) + 120;
    m.push((t >>> 24) & 255, (t >>> 16) & 255, (t >>> 8) & 255, t & 255);
    var key = [];
    for (var k = 0; k < 64; k += 2) key.push(parseInt(VL_KEY.substr(k, 2), 16));
    var box = VL_SECRETBOX(Uint8Array.from(m), new Uint8Array(24), Uint8Array.from(key));
    var all = [];
    for (var n = 0; n < 24; n++) all.push(0);
    for (var b = 0; b < box.length; b++) all.push(box[b]);
    return this._b64urlEncode(all);
  }

  // url: https://vidlink.pro/tv/{tmdbId}/{season}/{episode} (or /movie/{tmdbId})
  async _extractVidlink(url, label, mode) {
    this._vlDbg = "start";
    try {
      var m = String(url).match(/vidlink\.pro\/(tv|movie)\/(\d+)(?:\/(\d+)\/(\d+))?/);
      if (!m) { this._vlDbg = "bad url"; return []; }
      var api = "https://vidlink.pro/api/b/" + m[1] + "/" + this._vlEnc(m[2]) +
                (m[1] === "tv" ? "/" + m[3] + "/" + m[4] : "") + "?multiLang=0";
      var hdr = { "User-Agent": this.ua, "Referer": String(url), "Accept": "application/json" };
      // With this header the API answers with a DASH manifest; without it, plain MP4 files.
      if (mode !== "mp4") hdr["X-Playback-Environment"] = "dash-hevc";
      var res = await this.client.get(api, hdr);
      var st;
      try { st = JSON.parse(res.body).stream; } catch (e) { this._vlDbg = "api " + res.statusCode + " not json"; return []; }
      if (!st) { this._vlDbg = "api " + res.statusCode + " no stream"; return []; }
      var subs = [];
      var caps = st.captions || [];
      for (var i = 0; i < caps.length; i++) {
        if (caps[i] && caps[i].url && (this.pref("animeroute_pref_allsubs") === true || /^english/i.test(caps[i].language || ""))) subs.push({ file: caps[i].url, label: caps[i].language || "Unknown" });
      }
      var sh = { "User-Agent": this.ua };
      if (mode === "mp4") {
        // Direct signed MP4s, one per quality. The CDN has answered 428 to some requests, so
        // this is offered as its own, experimental, server rather than as a default.
        var q = st.qualities || {}, keys = Object.keys(q).sort(function (a, b) { return parseInt(b) - parseInt(a); });
        var outq = [];
        for (var k = 0; k < keys.length; k++) {
          if (!q[keys[k]] || !q[keys[k]].url || q[keys[k]].type !== "mp4") continue;
          outq.push({ url: q[keys[k]].url, originalUrl: q[keys[k]].url, quality: keys[k] + "p - VidLink MP4 " + label,
                      headers: sh, subtitles: subs });
        }
        if (!outq.length) this._vlDbg = "api " + res.statusCode + " type " + st.type + " no mp4 qualities";
        return outq;
      }
      if (!st.playlist) { this._vlDbg = "api " + res.statusCode + " type " + st.type + " no playlist"; return []; }
      var u = String(st.playlist).match(/^(https?:\/\/[^/]+)(\/[^?#]*)(\?[^#]*)?/);
      if (!u) { this._vlDbg = "bad playlist"; return []; }
      var cookie = st.playlistHeaders && st.playlistHeaders.Cookie ? st.playlistHeaders.Cookie : "";
      // The site wraps the CDN in its own proxy (surge.flooderrr.store/sacdn); the CDN cookie
      // rides along base64url-encoded in `sc`. The proxy only answers a vidlink Referer/Origin.
      var proxied = "https://surge.flooderrr.store/sacdn" + u[2] + "?host=" + encodeURIComponent(u[1]) +
                    (cookie ? "&sc=" + this._b64urlEncode(this._bytesOf(unescape(encodeURIComponent(cookie)))) : "");
      subs.sort(function (a, b) { return (/^english/i.test(b.label) ? 1 : 0) - (/^english/i.test(a.label) ? 1 : 0); });
      return [{
        url: proxied,
        originalUrl: proxied,
        quality: "480p - VidLink " + label,
        headers: { "User-Agent": this.ua, "Referer": "https://vidlink.pro/", "Origin": "https://vidlink.pro" },
        subtitles: subs,
      }];
    } catch (e) { this._vlDbg = "exception " + e; return []; }
  }

  async getVideoList(url) {
    var parts = String(url).split("||");
    var id = parseInt(parts[0], 10);
    var ep = parseInt(parts[1], 10);
    var title = parts[2] || "";
    if (!id || !ep) return [];

    var audioPref = this.pref("animeroute_pref_audio") || "sub_dub";
    var qualityPref = this.pref("animeroute_pref_quality") || "auto";
    var serverPref = this.pref("animeroute_pref_server") || "megaplay";

    var types = [];
    if (audioPref !== "dub") types.push("sub");
    if (audioPref !== "sub") types.push("dub");

    // Sub and Dub resolve side by side, each on its own instance because the duplicate
    // and subtitle caches the stream helpers keep are per-track state.
    var self = this;
    var results = await Promise.all(types.map(function (type) {
      return (new DefaultExtension())._resolveType(id, ep, title, type, serverPref, qualityPref);
    }));
    var byType = { sub: [], dub: [] };
    for (var i = 0; i < types.length; i++) byType[types[i]] = results[i];

    if (audioPref === "dub_sub") return byType.dub.concat(byType.sub);
    return byType.sub.concat(byType.dub);
  }

  // One audio track. Only the chosen server is asked; the other is tried only when the
  // chosen one has nothing, so a slow server never holds up a working one.
  async _resolveType(id, ep, title, type, serverPref, qualityPref) {
    var label = type === "sub" ? "Sub" : "Dub";
    var servers = await this._servers(id, ep, title, type);
    var order = { megaplay: ["megaplay", "vidlink"], vidlink: ["vidlink", "megaplay"], vidlink1080: ["vidlink1080", "megaplay", "vidlink"],
                  all: ["megaplay", "vidlink", "vidlink1080"] }[serverPref] || ["megaplay", "vidlink"];
    var both = serverPref === "all";
    var out = [], notes = [];
    for (var oi = 0; oi < order.length; oi++) {
      if (out.length && !both) break;
      var got;
      if (order[oi] === "megaplay") got = await this._megaStreams(servers, label, qualityPref);
      else got = await this._vidlinkStreams(servers, label, order[oi] === "vidlink1080" ? "mp4" : "dash");
      for (var gi = 0; gi < got.length; gi++) (got[gi].quality.indexOf("⚠") === 0 ? notes : out).push(got[gi]);
    }
    // Failure notes trail the playable streams so they never become the default.
    out = out.concat(notes);
    return out;
  }

  async _megaStreams(servers, label, qualityPref) {
    // vidtube.site and megaplay.buzz serve the same file (same data-id), and the CDN
    // only accepts the megaplay.buzz Referer, so resolve through megaplay for both.
    var embed = "";
    for (var si = 0; si < servers.length && !embed; si++) {
      var m = servers[si] && servers[si].url ? String(servers[si].url).match(/\/stream\/s-(\d+)\/(\d+)\/(sub|dub)/) : null;
      if (m && /(vidtube\.site|megaplay\.buzz)\//.test(servers[si].url)) embed = "https://megaplay.buzz/stream/s-" + m[1] + "/" + m[2] + "/" + m[3];
    }
    if (!embed) return [];
    this._seenSources = {};
    this._trackSubs = null;
    var out = await this._extractGetSourcesStreams(embed, embed.match(/\/(\d+)\//)[1], label, false);
    if (!out.length) return this._diag("MegaPlay", this._dbg);
    // MegaPlay's segment host sits behind a Cloudflare rate limit that answers 429 to a whole
    // network once it trips (seen on a home IP while a phone on mobile data played fine). The
    // playlists load either way, so check one segment and hand over to the next server
    // instead of returning a stream that can only spin.
    var blocked = await this._segmentBlocked(out[0]);
    if (blocked) return this._diag("MegaPlay", "its video host is rate-limiting this network (" + blocked + ")");
    return this._keepDownloaderAway(this._applyQuality(out, qualityPref));
  }

  // The app's downloader takes any entry whose `url` OR `originalUrl` ends in .m3u8/.m3u, then
  // fetches segments in parallel. MegaPlay's host answers that burst with a network-wide 429
  // (Cloudflare 1015) that also stops normal playback, so these entries must never match.
  // A throwaway query parameter moves the ending; the CDN ignores it. originalUrl mirrors url
  // (it is what the very first player open uses, so it has to be playable too).
  _keepDownloaderAway(streams) {
    for (var i = 0; i < streams.length; i++) {
      var u = streams[i].url;
      if (/\.(m3u8|m3u)$/i.test(u)) u = u + (u.indexOf("?") >= 0 ? "&" : "?") + "nodl=1";
      streams[i].url = u;
      streams[i].originalUrl = u;
    }
    return streams;
  }

  // Returns "" when the first segment of the stream is reachable, else a short reason.
  async _segmentBlocked(stream) {
    try {
      var pl = await this.client.get(stream.url, stream.headers || {});
      var lines = String(pl.body || "").split("\n");
      var seg = "";
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i].trim();
        if (ln && ln.charAt(0) !== "#") { seg = ln; break; }
      }
      if (!seg) return "";
      if (seg.indexOf("http") !== 0) seg = stream.url.substring(0, stream.url.lastIndexOf("/") + 1) + seg;
      var h = {};
      var src = stream.headers || {};
      for (var k in src) h[k] = src[k];
      h["Range"] = "bytes=0-0";
      var r = await this.client.get(seg, h);
      if (r.statusCode === 429 || r.statusCode === 403 || r.statusCode === 1015) return "HTTP " + r.statusCode;
    } catch (e) {}
    return "";
  }

  // A visible, unplayable entry that says why a server came back empty, so a failure on a
  // phone (where there is no console) can be read straight off the quality picker.
  _diag(name, why) {
    if (this.pref("animeroute_pref_diag") === false) return [];
    return [{ url: "https://animeroute.site/diagnostic", originalUrl: "https://animeroute.site/diagnostic",
              quality: "⚠ " + name + " failed: " + (why || "no streams"), headers: {}, subtitles: [] }];
  }

  async _vidlinkStreams(servers, label, mode) {
    for (var i = 0; i < servers.length; i++) {
      if (servers[i] && /vidlink\.pro\/(tv|movie)\//.test(servers[i].url || "")) {
        var got = await this._extractVidlink(servers[i].url, "[" + label + "]", mode);
        return got.length ? got : this._diag(mode === "mp4" ? "VidLink 1080p" : "VidLink", this._vlDbg);
      }
    }
    return [];
  }

  getFilterList() {
    var yr = [{ type_name: "SelectOption", name: "Any", value: "" }];
    var y = new Date().getFullYear() + 1;
    for (var i = y; i >= 1980; i--) yr.push({ type_name: "SelectOption", name: String(i), value: String(i) });
    function opts(a) { return a.map(function (x) { return { type_name: "SelectOption", name: x[0], value: x[1] }; }); }
    var genres = ["Action","Adventure","Comedy","Drama","Ecchi","Fantasy","Horror","Mahou Shoujo","Mecha","Music","Mystery","Psychological","Romance","Sci-Fi","Slice of Life","Sports","Supernatural","Thriller"];
    return [
      { type_name: "HeaderFilter", name: "Filters need no search text (they apply to the trending list)." },
      { type_name: "SelectFilter", name: "Sort", state: 0, values: opts([["Default", ""], ["Popularity", "POPULARITY_DESC"], ["Trending", "TRENDING_DESC"], ["Score", "SCORE_DESC"], ["Newest", "START_DATE_DESC"], ["Title", "TITLE_ROMAJI"]]) },
      { type_name: "SelectFilter", name: "Format", state: 0, values: opts([["Any", ""], ["TV", "TV"], ["Movie", "MOVIE"], ["OVA", "OVA"], ["ONA", "ONA"], ["Special", "SPECIAL"]]) },
      { type_name: "SelectFilter", name: "Status", state: 0, values: opts([["Any", ""], ["Airing", "RELEASING"], ["Finished", "FINISHED"], ["Not yet aired", "NOT_YET_RELEASED"]]) },
      { type_name: "SelectFilter", name: "Season", state: 0, values: opts([["Any", ""], ["Winter", "WINTER"], ["Spring", "SPRING"], ["Summer", "SUMMER"], ["Fall", "FALL"]]) },
      { type_name: "SelectFilter", name: "Year", state: 0, values: yr },
      { type_name: "GroupFilter", name: "Genres", state: genres.map(function (g) { return { type_name: "CheckBox", name: g, value: g }; }) },
    ];
  }

  getSourcePreferences() {
    return [
      {
        key: "animeroute_lang",
        listPreference: {
          title: "Title language",
          summary: "Which AniList title to show.",
          valueIndex: 0,
          entries: ["English", "Romaji", "Native"],
          entryValues: ["english", "romaji", "native"],
        },
      },
      {
        key: "animeroute_pref_server",
        listPreference: {
          title: "Server",
          summary: "Only the server you pick is contacted; if it has nothing for an episode the next one is tried. MegaPlay: up to 1080p HLS, streaming only (the site's VidPlay, Vidstream, Gogo and VidNest entries are all this same file). VidLink: 480p DASH, covers titles MegaPlay lacks, not downloadable. VidLink 1080p: direct MP4 files up to 1080p, experimental. All: every server in the picker, slowest to open.",
          valueIndex: 0,
          entries: ["MegaPlay (1080p HLS)", "VidLink (480p DASH)", "VidLink 1080p (MP4, experimental)", "All servers"],
          entryValues: ["megaplay", "vidlink", "vidlink1080", "all"],
        },
      },
      {
        key: "animeroute_pref_diag",
        switchPreferenceCompat: {
          title: "Show why a server failed",
          summary: "Adds a greyed '⚠ MegaPlay failed: ...' line at the end of the quality picker when a server returns nothing. Useful for telling me what went wrong on a phone.",
          value: true,
        },
      },
      {
        key: "animeroute_pref_allsubs",
        switchPreferenceCompat: {
          title: "All subtitle languages",
          summary: "Off: English tracks only (opens faster). On: every language the server offers.",
          value: false,
        },
      },
      {
        key: "animeroute_pref_quality",
        listPreference: {
          title: "Preferred quality",
          summary: "Plays this resolution first when the episode has it; every quality stays in the picker.",
          valueIndex: 0,
          entries: ["Auto (highest available)", "1080p", "720p", "480p", "360p"],
          entryValues: ["auto", "1080", "720", "480", "360"],
        },
      },
      {
        key: "animeroute_pref_audio",
        listPreference: {
          title: "Preferred audio",
          summary: "When both tracks are selected the first plays automatically; the second is a fallback.",
          valueIndex: 0,
          entries: ["Sub then Dub", "Dub then Sub", "Sub only", "Dub only"],
          entryValues: ["sub_dub", "dub_sub", "sub", "dub"],
        },
      },
    ];
  }

  // Pure-JS base64 decoder — atob() is not available in Mangayomi's QuickJS runtime.
  _b64dec(s) {
    var t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    s = s.replace(/[^A-Za-z0-9+/]/g, "");
    var out = "", i = 0;
    while (i < s.length) {
      var a = t.indexOf(s[i++]), b = t.indexOf(s[i++]);
      var c = t.indexOf(s[i++]), d = t.indexOf(s[i++]);
      if (a < 0 || b < 0) break;
      out += String.fromCharCode((a << 2) | (b >> 4));
      if (c >= 0) out += String.fromCharCode(((b & 15) << 4) | (c >> 2));
      if (d >= 0) out += String.fromCharCode(((c & 3) << 6) | d);
    }
    return out;
  }


  _alreadyResolved(m3u8) {
    if (!this._seenSources) return false;
    if (this._seenSources[m3u8]) return true;
    this._seenSources[m3u8] = true;
    return false;
  }

  _bytesOf(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0xff);
    return out;
  }

  _sha256(bytes) {
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
      0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
      0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
      0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
      0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
      0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
      0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
      0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
      0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    var H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    var msg = bytes.slice();
    var bitLen = msg.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    // Inputs here are a few hundred bytes at most, so the high length word is 0.
    msg.push(0, 0, 0, 0);
    msg.push((bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff);

    var rotr = function (x, n) { return ((x >>> n) | (x << (32 - n))) >>> 0; };
    var w = new Array(64);
    for (var off = 0; off < msg.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = ((msg[off + t * 4] << 24) | (msg[off + t * 4 + 1] << 16) |
                (msg[off + t * 4 + 2] << 8) | msg[off + t * 4 + 3]) >>> 0;
      }
      for (t = 16; t < 64; t++) {
        var s0 = (rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3)) >>> 0;
        var s1 = (rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10)) >>> 0;
        w[t] = (((w[t - 16] + s0) >>> 0) + ((w[t - 7] + s1) >>> 0)) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3];
      var e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        var ch = ((e & f) ^ (~e & g)) >>> 0;
        var temp1 = (((((h + S1) >>> 0) + ch) >>> 0) + ((K[t] + w[t]) >>> 0)) >>> 0;
        var S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        var maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        var temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e;
        e = (d + temp1) >>> 0;
        d = c; c = b; b = a;
        a = (temp1 + temp2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = [];
    for (var i = 0; i < 8; i++) {
      out.push((H[i] >>> 24) & 0xff, (H[i] >>> 16) & 0xff, (H[i] >>> 8) & 0xff, H[i] & 0xff);
    }
    return out;
  }

  _hmacSha256(keyStr, msgStr) {
    var key = this._bytesOf(keyStr);
    if (key.length > 64) key = this._sha256(key);
    while (key.length < 64) key.push(0);
    var ipad = [], opad = [];
    for (var i = 0; i < 64; i++) { ipad.push(key[i] ^ 0x36); opad.push(key[i] ^ 0x5c); }
    var inner = this._sha256(ipad.concat(this._bytesOf(msgStr)));
    return this._sha256(opad.concat(inner));
  }

  _aesTables() {
    if (this._aesT) return this._aesT;
    var sbox = new Array(256);
    var inv = new Array(256);
    var p = 1, q = 1;
    // Walk the generator 3 through GF(2^8) to build the S-box affinely.
    do {
      p = (p ^ (p << 1) ^ (p & 0x80 ? 0x1b : 0)) & 0xff;
      q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff;
      if (q & 0x80) q ^= 0x09;
      var x = (q ^ ((q << 1) | (q >>> 7)) ^ ((q << 2) | (q >>> 6)) ^
        ((q << 3) | (q >>> 5)) ^ ((q << 4) | (q >>> 4))) & 0xff;
      sbox[p] = x ^ 0x63;
    } while (p !== 1);
    sbox[0] = 0x63;
    for (var i = 0; i < 256; i++) inv[sbox[i]] = i;
    this._aesT = { sbox: sbox, inv: inv };
    return this._aesT;
  }

  _gmul(a, b) {
    var r = 0;
    for (var i = 0; i < 8; i++) {
      if (b & 1) r ^= a;
      var hi = a & 0x80;
      a = (a << 1) & 0xff;
      if (hi) a ^= 0x1b;
      b >>= 1;
    }
    return r & 0xff;
  }

  // Key schedule for any AES key length. MegaPlay uses a 32-byte key (Nk 8,
  // 14 rounds); the extra SubWord at i % Nk === 4 applies only at that size.
  _expandKey(key) {
    var T = this._aesTables();
    var rcon = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];
    var nk = key.length / 4;
    var rounds = nk + 6;
    var w = [];
    for (var i = 0; i < nk; i++) {
      w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    }
    for (i = nk; i < 4 * (rounds + 1); i++) {
      var t = w[i - 1].slice();
      if (i % nk === 0) {
        t.push(t.shift());
        t = t.map(function (b) { return T.sbox[b]; });
        t[0] ^= rcon[i / nk - 1];
      } else if (nk > 6 && i % nk === 4) {
        t = t.map(function (b) { return T.sbox[b]; });
      }
      var prev = w[i - nk];
      w.push(t.map(function (b, j) { return b ^ prev[j]; }));
    }
    return { w: w, rounds: rounds };
  }

  _invShiftRows(s) {
    for (var r = 1; r < 4; r++) {
      var row = [s[r], s[4 + r], s[8 + r], s[12 + r]];
      for (var c = 0; c < 4; c++) s[c * 4 + r] = row[(c - r + 4) % 4];
    }
  }

  _invMixColumns(s) {
    for (var c = 0; c < 4; c++) {
      var a0 = s[c * 4], a1 = s[c * 4 + 1], a2 = s[c * 4 + 2], a3 = s[c * 4 + 3];
      s[c * 4] = this._gmul(a0, 14) ^ this._gmul(a1, 11) ^ this._gmul(a2, 13) ^ this._gmul(a3, 9);
      s[c * 4 + 1] = this._gmul(a0, 9) ^ this._gmul(a1, 14) ^ this._gmul(a2, 11) ^ this._gmul(a3, 13);
      s[c * 4 + 2] = this._gmul(a0, 13) ^ this._gmul(a1, 9) ^ this._gmul(a2, 14) ^ this._gmul(a3, 11);
      s[c * 4 + 3] = this._gmul(a0, 11) ^ this._gmul(a1, 13) ^ this._gmul(a2, 9) ^ this._gmul(a3, 14);
    }
  }

  _decryptBlock(block, sched) {
    var T = this._aesTables();
    var w = sched.w;
    var s = block.slice();
    var addRound = function (round) {
      for (var c = 0; c < 4; c++) {
        for (var r = 0; r < 4; r++) s[c * 4 + r] ^= w[round * 4 + c][r];
      }
    };
    addRound(sched.rounds);
    for (var round = sched.rounds - 1; round >= 1; round--) {
      this._invShiftRows(s);
      for (var i = 0; i < 16; i++) s[i] = T.inv[s[i]];
      addRound(round);
      this._invMixColumns(s);
    }
    this._invShiftRows(s);
    for (var j = 0; j < 16; j++) s[j] = T.inv[s[j]];
    addRound(0);
    return s;
  }

  _aesCbcDecrypt(cipher, key, iv) {
    var sched = this._expandKey(key);
    var out = [];
    var prev = iv.slice();
    for (var off = 0; off + 16 <= cipher.length; off += 16) {
      var block = cipher.slice(off, off + 16);
      var plain = this._decryptBlock(block, sched);
      for (var i = 0; i < 16; i++) out.push(plain[i] ^ prev[i]);
      prev = block;
    }
    // Strip PKCS#7 if it looks well-formed.
    var pad = out[out.length - 1];
    if (pad >= 1 && pad <= 16 && out.length >= pad) {
      var ok = true;
      for (var k = out.length - pad; k < out.length; k++) if (out[k] !== pad) ok = false;
      if (ok) out = out.slice(0, out.length - pad);
    }
    return out;
  }

  _b64urlEncode(bytes) {
    var t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    var out = "", i = 0, n = bytes.length;
    while (i < n) {
      var a = bytes[i++];
      out += t[a >> 2];
      if (i === n) { out += t[(a & 3) << 4]; break; }
      var b = bytes[i++];
      out += t[((a & 3) << 4) | (b >> 4)];
      if (i === n) { out += t[(b & 15) << 2]; break; }
      var c = bytes[i++];
      out += t[((b & 15) << 2) | (c >> 6)];
      out += t[c & 63];
    }
    return out; // padding omitted, as the player's own encoder does
  }

  _b64urlDecodeBytes(str) {
    return this._bytesOf(this._b64dec(String(str).replace(/-/g, "+").replace(/_/g, "/")));
  }

  // ------------------------------------------------------------- megaplay

  // `enc` is AES-256-CBC over the JSON that used to sit in `sources`, keyed with
  // constants the player hands out in plain text. Returns the playlist URL, or
  // "" if the shape changed — a rotated key surfaces as an empty picker, not a
  // crash, and the rest of the server walk carries on.
  _decodeEncSources(enc) {
    try {
      var key = this._bytesOf(MEGAPLAY_ENC_KEY);
      while (key.length < 32) key.push(0);
      var iv = this._bytesOf(MEGAPLAY_ENC_IV);
      while (iv.length < 16) iv.push(0);
      var plain = this._aesCbcDecrypt(this._b64urlDecodeBytes(enc), key.slice(0, 32), iv.slice(0, 16));
      var text = "";
      for (var i = 0; i < plain.length; i++) text += String.fromCharCode(plain[i]);
      var data = JSON.parse(text);
      if (typeof data === "string") return data;
      if (data && data.file) return data.file;
      if (Array.isArray(data) && data.length) return data[0].file || data[0].url || "";
      if (data && data.sources) {
        if (typeof data.sources === "string") return data.sources;
        if (data.sources.file) return data.sources.file;
        if (Array.isArray(data.sources) && data.sources.length) return data.sources[0].file || "";
      }
    } catch (e) {}
    return "";
  }

  // The CDN 403s a master playlist that carries no ?token=. The token is
  // base64url("<expiry>|<id1>/<id2>") + "." + base64url(its HMAC-SHA256), where
  // the two ids are the 32-hex path components of the playlist URL — exactly
  // what lib/e1-player.min.js builds before handing the URL to jwplayer. Media
  // playlists and segments below the master need no token.
  _signCdnUrl(url) {
    if (!url || /[?&]token=/.test(url)) return url;
    var m = String(url).match(/\/([a-f0-9]{32})\/([a-f0-9]{32})\//i);
    if (!m) return url;
    var path = m[1].toLowerCase() + "/" + m[2].toLowerCase();
    var msg = (Math.floor(Date.now() / 1000) + MEGAPLAY_TOKEN_TTL) + "|" + path;
    var token = this._b64urlEncode(this._bytesOf(msg)) + "." +
                this._b64urlEncode(this._hmacSha256(MEGAPLAY_CDN_SECRET, msg));
    return url + (url.indexOf("?") >= 0 ? "&" : "?") + "token=" + token;
  }

  // Base URL of the unwrapping proxy, or "" when it is switched off.
  //
  // The URL is pre-filled so turning this on is a single toggle — nobody has to
  // know or type the address. The box stays editable for anyone pointing at a
  // deployed worker, and anything that is not an http(s) origin is ignored
  // rather than pasted into a stream URL.
  proxyBase() {
    var on = false;
    try { on = new SharedPreferences().get("animeroute_pref_proxy_enabled"); } catch (e) {}
    if (on !== true) return "";
    var raw = "";
    try { raw = String(new SharedPreferences().get("animeroute_pref_proxy_url") || "").trim(); } catch (e) {}
    // Empty box → fall back to the default rather than silently doing nothing.
    if (!raw) raw = DEFAULT_PROXY;
    if (!/^https?:\/\/[^/\s]+/.test(raw)) return "";
    return raw.replace(/\/+$/, "");
  }

  // The downloader takes the FIRST entry whose whole originalUrl ends in
  // .m3u8/.m3u (a signed ?token=... URL is rejected) and fetches its url. Only
  // VidPlay's CDN (vidtube) survives the app's parallel segment pool; MegaPlay,
  // VidCloud and the rest answer 429 partway through. So when the list holds a
  // VidPlay entry only those get an alias param (CDNs read params by name and
  // ignore it) and every other server stays unmatched; with none, all get it so
  // a download can at least start.
  _applyDownloadAlias(streams) {
    var good = function (st) {
      var ref = st.headers && st.headers.Referer ? String(st.headers.Referer) : "";
      return /vidplay/i.test(String(st.quality || "")) || ref.indexOf("vidtube") >= 0;
    };
    var any = false;
    for (var i = 0; i < streams.length; i++) if (good(streams[i])) { any = true; break; }
    for (var j = 0; j < streams.length; j++) {
      var u = streams[j].originalUrl;
      if (!u || (any && !good(streams[j]))) continue;
      if (/\.(m3u8|m3u)$/i.test(u)) continue;
      streams[j].originalUrl = u + (u.indexOf("?") >= 0 ? "&" : "?") + "x=.m3u8";
    }
    return streams;
  }

  // Emit one server's playlists into `streams`.
  //
  // When a playlist needs a body-level fix (PNG-wrapped segments or ad
  // injection — see _playlistNeedsFix/_markWrapped) and the viewer has the
  // proxy switched on, a "⟨fixed⟩" entry is emitted ahead of each direct one:
  // on Windows/Android that is the only thing that plays, since libmpv cannot
  // open a corrected body any other way. The direct entries stay as fallback
  // for platforms where the raw stream might already be fine, and so the
  // source degrades to plain behaviour when the proxy is not running.
  _emitStreams(streams, playlists, m3u8, audioLabel, hdrs, subtitles, proxyReferer) {
    var proxy = playlists.wrapped ? this.proxyBase() : "";
    for (var p = 0; proxy && p < playlists.length; p++) {
      var pl = playlists[p];
      var proxyUrl = proxy + "/m3u8?url=" + encodeURIComponent(pl.url) +
                     "&referer=" + encodeURIComponent(proxyReferer);
      streams.push({
        // Mangayomi 0.8.9 opens originalUrl, while newer releases open url.
        // Keep both fields on the corrected stream so the fixed entry behaves
        // consistently on every supported app version.
        url: proxyUrl,
        // The downloader only accepts an originalUrl that ends in .m3u8; the
        // proxy reads its params by name, so the extra one is ignored and the
        // URL still plays when the player opens it directly.
        originalUrl: proxyUrl,
        quality: (pl.label ? pl.label + " - " : "") + audioLabel + " ⟨fixed⟩",
        // The proxy attaches the upstream Referer itself; forwarding ours would
        // make Mangayomi send it to the proxy instead.
        headers: { "User-Agent": this.ua },
        subtitles: subtitles,
      });
    }
    for (var v = 0; v < playlists.length; v++) {
      streams.push({
        url: playlists[v].url,
        // An inlined playlist has no URL of its own; keep the real one here so
        // the app still has something addressable to fall back on.
        originalUrl: playlists[v].originalUrl || m3u8,
        quality: (playlists[v].label ? playlists[v].label + " - " : "") + audioLabel,
        headers: hdrs,
        subtitles: subtitles,
      });
    }
  }

  // Tag a variant list as coming from a PNG-wrapping CDN. Carried as a property
  // on the array so the existing callers, which only read length and indexes,
  // keep working unchanged.
  _markWrapped(list) {
    list.wrapped = true;
    return list;
  }

  // Known nekostream-family CDN hostnames that serve PNG-wrapped MPEG-TS segments.
  _isWrappedCdnUrl(url) {
    var hosts = ["nekostream.site", "norami.top", "kotocdn.site", "ibyteimg.com", "byteimg.com", "ipstatp.com"];
    for (var i = 0; i < hosts.length; i++) {
      if ((url || "").indexOf(hosts[i]) >= 0) return true;
    }
    return false;
  }


  // Convert a WebVTT timestamp to SRT format.
  // lostproject.club VTTs use MM:SS.mmm (no hours); libmpv rejects this two-part form.
  _vttTsToSrt(ts) {
    var dotIdx = ts.lastIndexOf(".");
    var ms = ts.substring(dotIdx + 1);
    var parts = ts.substring(0, dotIdx).split(":");
    while (parts.length < 3) parts.unshift("00");
    return parts.join(":") + "," + ms;
  }

  _vttToSrt(vtt) {
    var lines = vtt.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    var srt = "", cueNum = 1, i = 0;
    while (i < lines.length && lines[i].trim() !== "") i++;
    while (i < lines.length) {
      while (i < lines.length && lines[i].trim() === "") i++;
      if (i >= lines.length) break;
      var line = lines[i];
      if (/^(NOTE|STYLE|REGION)\b/.test(line)) {
        while (i < lines.length && lines[i].trim() !== "") i++;
        continue;
      }
      if (line.indexOf("-->") < 0) { i++; if (i >= lines.length) break; line = lines[i]; }
      if (line.indexOf("-->") < 0) { i++; continue; }
      var m = line.match(/([\d:]+\.\d{3})\s*-->\s*([\d:]+\.\d{3})/);
      if (!m) { i++; continue; }
      var start = this._vttTsToSrt(m[1]), end = this._vttTsToSrt(m[2]);
      i++;
      var textLines = [];
      while (i < lines.length && lines[i].trim() !== "") {
        textLines.push(lines[i].replace(/<[\d:]+\.\d{3}>/g, ""));
        i++;
      }
      if (textLines.length > 0) {
        srt += cueNum + "\n" + start + " --> " + end + "\n" + textLines.join("\n") + "\n\n";
        cueNum++;
      }
    }
    return srt || vtt;
  }

  // Download subtitle tracks with the correct Referer (lostproject.club 403s without it),
  // convert VTT→SRT so libmpv handles the timestamps correctly, return inline text.
  async _inlineSubtitles(tracks, referer) {
    if (!Array.isArray(tracks)) return [];
    var all = this.pref("animeroute_pref_allsubs") === true;
    var wanted = [];
    for (var t = 0; t < tracks.length; t++) {
      var track = tracks[t];
      if (!track || !track.file || track.kind === "thumbnails") continue;
      if (!all && !/^english/i.test(track.label || "")) continue;
      wanted.push(track);
      if (!all && wanted.length >= 2) break;
    }
    // The subtitle host wants the embed's Referer and an entry cannot carry headers,
    // so the text is fetched here (all tracks at once) and handed over inline.
    var self = this;
    var got = await Promise.all(wanted.map(async function (track) {
      try {
        var res = await self.client.get(track.file, { "User-Agent": self.ua, "Referer": referer });
        var body = (res.body || "").replace(/^\s+/, "");
        if (body.indexOf("WEBVTT") !== 0) return null;
        return { file: self._vttToSrt(body), label: track.label || "Unknown" };
      } catch (e) { return null; }
    }));
    return got.filter(function (x) { return !!x; });
  }

  // Subtitles for one audio track, downloaded once. The alternate servers carry
  // the same episode, and the tracks are inlined as text rather than as URLs, so
  // the first server's files play against any of them. Re-downloading per server
  // cost several seconds on slow subtitle hosts. An empty result is not cached,
  // so a hardsub server that reports no tracks does not starve the next one.
  async _trackSubtitles(tracks, referer) {
    if (this._trackSubs && this._trackSubs.length) return this._trackSubs;
    var subtitles = await this._inlineSubtitles(tracks, referer);
    if (subtitles.length) this._trackSubs = subtitles;
    return subtitles;
  }

  // Resolve a server linkId → embed URL → array of playable streams.
  async _resolveStreams(linkId, audioLabel, isExtra) {
    var embedUrl = "";
    try {
      var serverRes = await this.client.get(
        AR_BASE + "/ajax/server?get=" + encodeURIComponent(linkId),
        { "User-Agent": this.ua, "Referer": AR_BASE + "/", "X-Requested-With": "XMLHttpRequest", "Accept": "application/json, text/javascript, */*; q=0.01" }
      );
      var serverData;
      try { serverData = JSON.parse(serverRes.body); } catch (e) { return []; }
      if (!serverData || !serverData.result) return [];
      if (typeof serverData.result === "string") embedUrl = serverData.result;
      else if (serverData.result.url) embedUrl = serverData.result.url;
      else if (serverData.result.link) embedUrl = serverData.result.link;
    } catch (e) { return []; }
    if (!embedUrl) return [];

    // /stream/s-{N}/{id}/{sub|dub} — megaplay, vidwish, and similar hosts
    var gsM = embedUrl.match(/\/stream\/s-\d+\/(\d+)\/(sub|dub)/);
    if (gsM) {
      return await this._extractGetSourcesStreams(embedUrl, gsM[1], audioLabel, isExtra);
    }
    if (embedUrl.indexOf("vidtube.site/stream/") >= 0) {
      return await this._extractVidtubeStreams(embedUrl, audioLabel, isExtra);
    }
    if (embedUrl.includes(".m3u8") || embedUrl.includes(".mp4")) {
      return [{ url: embedUrl, originalUrl: embedUrl, quality: audioLabel, headers: { "User-Agent": this.ua, "Referer": AR_BASE + "/" }, subtitles: [] }];
    }
    var hi = embedUrl.indexOf("#");
    if (hi >= 0) {
      var dec = this._b64dec(embedUrl.substring(hi + 1));
      if (dec && (dec.includes(".m3u8") || dec.includes(".mp4"))) {
        var om = embedUrl.match(/^(https?:\/\/[^/]+)/);
        return [{ url: dec, originalUrl: dec, quality: audioLabel, headers: { "User-Agent": this.ua, "Referer": om ? om[1] + "/" : AR_BASE + "/" }, subtitles: [] }];
      }
    }
    return [];
  }

  // Extract streams via {host}/stream/getSources?id={dataId} (megaplay, vidwish, etc.)
  // The URL path ID (e.g. /stream/s-2/169702/sub) is NOT the getSources ID — it's an
  // internal routing key. The real ID lives as data-id in the embed page's HTML.
  // Fetching the page first (with the site Referer) gives us the correct ID.
  async _extractGetSourcesStreams(embedUrl, streamId, audioLabel, isExtra) {
    var streams = [];
    this._dbg = "start";
    try {
      var hostM = embedUrl.match(/^(https?:\/\/[^/]+)/);
      if (!hostM) return streams;
      var apiHost = hostM[1];

      // Fetch the embed page to resolve the real getSources ID.
      var getSrcId = streamId; // fallback: URL path ID (likely wrong, but better than nothing)
      try {
        var pageRes = await this.client.get(embedUrl, { "User-Agent": this.ua, "Referer": AR_BASE + "/" });
        var pageBody = pageRes.body || "";
        this._dbg = "page " + pageRes.statusCode + " len " + pageBody.length;
        var pageIdM = pageBody.match(/data-id="(\d+)"/) || pageBody.match(/<title>File (\d+)/i);
        if (pageIdM) getSrcId = pageIdM[1];
      } catch (e) { this._dbg = "page error " + e; }

      var srcRes = await this.client.get(
        apiHost + "/stream/getSources?id=" + getSrcId,
        { "User-Agent": this.ua, "Referer": apiHost + "/", "X-Requested-With": "XMLHttpRequest", "Accept": "application/json" }
      );
      var srcData;
      try { srcData = JSON.parse(srcRes.body); } catch (e) { this._dbg = "getSources " + srcRes.statusCode + " not json"; return streams; }
      this._dbg = "getSources " + srcRes.statusCode + " keys " + Object.keys(srcData).join(",");
      var m3u8 = "";
      if (srcData.sources) {
        if (typeof srcData.sources === "string") m3u8 = srcData.sources;
        else if (srcData.sources.file) m3u8 = srcData.sources.file;
        else if (Array.isArray(srcData.sources) && srcData.sources.length) m3u8 = srcData.sources[0].file || srcData.sources[0].url || "";
      }
      // September 2026: the sources array went away and `enc` took its place.
      if (!m3u8 && srcData.enc) m3u8 = this._decodeEncSources(srcData.enc);
      if (!m3u8) { this._dbg += " | no playlist decoded"; return streams; }
      // Dedupe before signing — a token carries a timestamp, so two signatures
      // of the same playlist never match.
      if (this._alreadyResolved(m3u8)) return streams; // another server, same file
      m3u8 = this._signCdnUrl(m3u8);
      var hdrs = { "User-Agent": this.ua, "Referer": apiHost + "/" };
      var subtitles = await this._trackSubtitles(srcData.tracks, apiHost + "/");
      var variants = await this._resolveHlsVariants(m3u8, hdrs, isExtra);
      if (variants === null) { this._dbg += " | master playlist blocked"; return streams; } // CDN blocked (Cloudflare) — skip this server
      var playlists = variants;
      if (!playlists.length) {
        playlists = [{ url: m3u8, label: "" }];
        playlists.wrapped = variants.wrapped;
      }
      this._emitStreams(streams, playlists, m3u8, audioLabel, hdrs, subtitles, apiHost + "/");
    } catch (e) { this._dbg = "exception " + e; }
    return streams;
  }

  // Extract streams from vidtube.site embed: fetch page → getSourcesNew API → m3u8 → quality variants.
  async _extractVidtubeStreams(embedUrl, audioLabel, isExtra) {
    var streams = [];
    try {
      var res = await this.client.get(embedUrl, { "User-Agent": this.ua, "Referer": AR_BASE + "/" });
      var html = res.body || "";
      var idM = html.match(/getSourcesNew\?id=(\d+)/) || html.match(/<title>File (\d+)/i);
      if (!idM) return streams;
      var fileId = idM[1];
      var typeM = embedUrl.match(/\/(sub|dub)(?:[?#]|$)/);
      var type = typeM ? typeM[1] : "sub";

      var srcRes = await this.client.get(
        "https://vidtube.site/stream/getSourcesNew?id=" + fileId + "&type=" + type,
        { "User-Agent": this.ua, "Referer": "https://vidtube.site/", "X-Requested-With": "XMLHttpRequest", "Accept": "application/json, text/javascript, */*; q=0.01" }
      );
      var srcData;
      try { srcData = JSON.parse(srcRes.body); } catch (e) { return streams; }

      var m3u8 = "";
      if (srcData.sources) {
        if (typeof srcData.sources === "string") m3u8 = srcData.sources;
        else if (srcData.sources.file) m3u8 = srcData.sources.file;
        else if (Array.isArray(srcData.sources) && srcData.sources.length) m3u8 = srcData.sources[0].file || srcData.sources[0].url || "";
      }
      if (!m3u8 && srcData.enc) m3u8 = this._decodeEncSources(srcData.enc);
      if (!m3u8) return streams;
      if (this._alreadyResolved(m3u8)) return streams; // another server, same file
      m3u8 = this._signCdnUrl(m3u8);
      var subtitles = await this._trackSubtitles(srcData.tracks, "https://vidtube.site/");
      var hdrs = { "User-Agent": this.ua, "Referer": "https://vidtube.site/" };
      var variants = await this._resolveHlsVariants(m3u8, hdrs, isExtra);
      if (variants === null) return streams; // CDN blocked (Cloudflare) — skip this server
      var playlists = variants;
      if (!playlists.length) {
        playlists = [{ url: m3u8, label: "" }];
        playlists.wrapped = variants.wrapped;
      }
      this._emitStreams(streams, playlists, m3u8, audioLabel, hdrs, subtitles, "https://vidtube.site/");
    } catch (e) {}
    return streams;
  }

  // Ad CDNs seen injecting fake segments. Fast path only — the host-mismatch
  // rule below is the general check and catches hosts not listed here.
  get AD_SEGMENT_HOSTS() {
    return ["ibyteimg.com", "byteimg.com", "doubleclick.net", "googlesyndication.com"];
  }

  // Last two labels of a hostname. Coarse, but enough to tell "same CDN,
  // different shard" (9hjkrt.nekostream.site vs cdn.nekostream.site) from
  // "an entirely unrelated advertiser".
  _isAdHost(domain) {
    var adHosts = this.AD_SEGMENT_HOSTS;
    for (var i = 0; i < adHosts.length; i++) if (domain === adHosts[i]) return true;
    return false;
  }

  _rootDomain(host) {
    var parts = (host || "").toLowerCase().split(".");
    return parts.length >= 2 ? parts.slice(-2).join(".") : (host || "").toLowerCase();
  }

  // A well-formed playlist is not the same thing as a playable one.
  //
  // Under ad-injection this upstream returns a valid m3u8 whose segments are
  // mostly 1x1 PNGs padded to ~500 KB and hosted on an ad CDN — observed at
  // ~55s of real video against ~1375s of junk, with no #EXT-X-DISCONTINUITY to
  // mark it. The player decodes the few real segments at the head, fails to
  // demux the rest, races to #EXT-X-ENDLIST, and Mangayomi concludes the
  // episode finished and auto-advances — which surfaces to the user as the
  // player skipping through the whole season without playing anything.
  //
  // Judge by duration rather than segment count: a handful of long real
  // segments among many short ad ones is still watchable, and vice versa.
  _playlistIsPoisoned(body, playlistUrl) {
    var hostM = (playlistUrl || "").match(/^https?:\/\/([^/]+)/);
    if (!hostM) return false;
    var ownRoot = this._rootDomain(hostM[1]);
    var lines = String(body).split("\n");
    var segs = [];

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line.indexOf("#EXTINF:") !== 0) continue;
      var dur = parseFloat(line.slice(8)) || 0;
      var uri = "";
      for (var j = i + 1; j < lines.length; j++) {
        var cand = lines[j].trim();
        if (!cand || cand.charAt(0) === "#") continue;
        uri = cand;
        break;
      }
      if (!uri) continue;
      // Relative URIs resolve against the playlist, so they are own-host.
      var dom = ownRoot;
      if (uri.indexOf("http") === 0) {
        var segHostM = uri.match(/^https?:\/\/([^/]+)/);
        if (segHostM) dom = this._rootDomain(segHostM[1]);
      }
      segs.push({ dur: dur, dom: dom });
    }
    if (segs.length === 0) return false;

    // Which domain carries the actual episode? NOT necessarily the playlist's
    // own host — plenty of providers serve the playlist from one domain and
    // every segment from a CDN on another. Assuming otherwise made a clean
    // stream look 100% foreign and rejected it outright.
    var byDom = {};
    for (var k = 0; k < segs.length; k++) {
      if (!byDom[segs[k].dom]) byDom[segs[k].dom] = 0;
      byDom[segs[k].dom] += segs[k].dur;
    }
    var contentDom = null;
    if (byDom[ownRoot]) {
      contentDom = ownRoot;                       // playlist host present → that is the content
    } else if (!this._isAdHost(segs[0].dom)) {
      contentDom = segs[0].dom;                   // else the lead segment; playlists open with content
    } else {
      var best = -1;                              // ad pre-roll: fall back to the largest non-ad domain
      for (var d in byDom) {
        if (!this._isAdHost(d) && byDom[d] > best) { best = byDom[d]; contentDom = d; }
      }
    }
    if (contentDom === null) return true;         // every domain present is a known ad host

    var realSec = 0, foreignSec = 0;
    for (var k2 = 0; k2 < segs.length; k2++) {
      var foreign = segs[k2].dom !== contentDom || this._isAdHost(segs[k2].dom);
      if (foreign) foreignSec += segs[k2].dur; else realSec += segs[k2].dur;
    }

    var total = realSec + foreignSec;
    if (total <= 0) return false; // nothing parseable — let the player decide
    // Keep a stream that still contains a plausible episode, however much ad
    // padding sits alongside it. Poisoned streams leave about a minute.
    if (realSec >= 300) return false;
    return (foreignSec / total) > 0.5;
  }

  // Whether a fetched playlist body needs help the extension itself cannot
  // provide — currently just ad-injection (real bytes, wrong segments mixed
  // in). This is a body problem, not a URL problem: libmpv's real HLS demuxer
  // cannot be handed a corrected body directly (data:/memory: URIs fail
  // outright — confirmed against the app's own libmpv-2.dll, see
  // [[libmpv-playlist-delivery]]), so the only working fix is having the
  // local/worker proxy re-serve the corrected body over real HTTP. This just
  // detects the need; _markWrapped is what tells _emitStreams to offer that
  // proxied entry.
  //
  // MegaPlay's segments carry decorative extensions (.jpg/.html/.js/.css/…)
  // over plain MPEG-TS — v0.4.20 assumed ffmpeg's HLS demuxer would refuse
  // these ("is not in allowed_extensions", reproduced with a standalone
  // ffprobe) and rewrote every playlist to hide it. Replaying the same URL
  // against the app's actual libmpv-2.dll instead played it cleanly for 100+
  // segments with no allowed_extensions error at all: that restriction is a
  // generic ffmpeg/ffprobe CLI default, not something the HLS demuxer's own
  // segment fetcher enforces here. So fake extensions are not treated as
  // needing a fix — doing so only added a proxy dependency (and, before this
  // rewrite, a broken data: URI) for something that already plays.
  _playlistNeedsFix(body, url, checkPoison) {
    return !!(checkPoison && this._playlistIsPoisoned(body, url));
  }

  // Every variant we hand back is fetched once, where before only the leading
  // one was probed for ad poisoning. A mislabelled segment makes an entry
  // unplayable rather than merely worth skipping, so it is not something that
  // can be left for the viewer to notice — and the CDN serves these in well
  // under a second. The poison probe rides along on the same fetch. Entries
  // are returned with their real CDN URL unchanged; a fix, when one is
  // needed, only ever comes from the proxy (see _playlistNeedsFix), so the
  // whole list is flagged wrapped rather than rewriting any URL here.
  async _preparePlaylists(variants, headers, isExtra) {
    var out = [];
    var anyFix = false;
    for (var i = 0; i < variants.length; i++) {
      var body = "";
      try { body = (await this.client.get(variants[i].url, headers)).body || ""; } catch (e) {}
      // Unreadable playlist: hand back the URL and let the player try.
      if (body.indexOf("#EXTM3U") < 0) { out.push(variants[i]); continue; }
      if (this._playlistNeedsFix(body, variants[i].url, i === 0 && !isExtra)) anyFix = true;
      out.push(variants[i]);
    }
    if (anyFix) this._markWrapped(out);
    return out;
  }

  // Fetch a master HLS playlist and return one entry per quality variant.
  // Returns [] if the URL is a flat media playlist (no #EXT-X-STREAM-INF, use as-is).
  // Returns null if the response is not a valid m3u8 (Cloudflare block, error, or fetch failure).
  // nekostream.site streams and any playlist needing a body-level fix are routed
  // through the local/worker proxy, which re-serves a corrected body over real HTTP.
  async _resolveHlsVariants(masterUrl, headers, isExtra) {
    // Only the proxy can hand the player a corrected body — see
    // _playlistNeedsFix. A megaplay.buzz Referer does not by itself imply a
    // proxy: its CDN's decorative segment extensions play fine as-is (see
    // _playlistNeedsFix), so ad-injection, detected per-playlist below, is
    // the only remaining reason a non-neko host would need one.
    var isNeko = this._isWrappedCdnUrl(masterUrl);
    try {
      var res = await this.client.get(masterUrl, headers);
      var body = res.body || "";
      if (body.indexOf("#EXTM3U") < 0) return null; // not a valid m3u8 (blocked or error)
      if (body.indexOf("#EXT-X-STREAM-INF") < 0) {
        // Flat media playlist, and its body is already in hand.
        if (isNeko) {
          return this._markWrapped([{ url: masterUrl, label: "Auto" }]);
        }
        return this._playlistNeedsFix(body, masterUrl, !isExtra) ? this._markWrapped([]) : [];
      }
      var lastSlash = masterUrl.lastIndexOf("/");
      var baseDir = lastSlash > 0 ? masterUrl.substring(0, lastSlash + 1) : masterUrl;
      var lines = body.split("\n");
      var variants = [];
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.indexOf("#EXT-X-STREAM-INF:") !== 0) continue;
        var resM = line.match(/RESOLUTION=\d+x(\d+)/);
        var bwM  = line.match(/BANDWIDTH=(\d+)/);
        var label = resM ? resM[1] + "p" : (bwM ? Math.round(parseInt(bwM[1]) / 1000) + "kbps" : "Auto");
        for (var j = i + 1; j < lines.length; j++) {
          var u = lines[j].trim();
          if (!u || u.charAt(0) === "#") continue;
          variants.push({ url: u.indexOf("http") === 0 ? u : baseDir + u, label: label });
          break;
        }
      }
      variants.sort(function(a, b) { return (parseInt(b.label) || 0) - (parseInt(a.label) || 0); });

      if (isNeko) {
        // nekostream-family CDN: MPEG-TS behind a PNG header. iOS AVPlayer scans
        // forward to the 0x47 sync and plays; libmpv (Windows/Android) cannot,
        // and the episode buffers forever. Flagged so the emitter can offer an
        // unwrapped entry when the viewer has the proxy switched on — nothing an
        // extension returns can fix the bytes.
        return this._markWrapped(variants);
      }

      // The variant URLs come straight from the master body; fetching each one only to
      // look for ad segments cost a round trip per quality for nothing the player needs.
      return variants;
    } catch (e) {}
    return null; // network/parse error
  }
}
