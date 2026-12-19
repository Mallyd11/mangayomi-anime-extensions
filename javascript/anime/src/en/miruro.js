const mangayomiSources = [
  {
    "name": "Miruro",
    "id": 617345892,
    "baseUrl": "https://www.miruro.to",
    "lang": "en",
    "typeSource": "single",
    "iconUrl": "https://www.google.com/s2/favicons?sz=256&domain=https://www.miruro.to",
    "dateFormat": "",
    "dateFormatLocale": "",
    "isNsfw": false,
    "hasCloudflare": false,
    "sourceCodeUrl": "https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/refs/heads/main/javascript/anime/src/en/miruro.js",
    "apiUrl": "",
    "version": "6.3.11",
    "isManga": false,
    "itemType": 1,
    "isFullData": false,
    "appMinVerReq": "0.5.0",
    "additionalParams": "",
    "sourceCodeLanguage": 1,
    "notes": "",
    "pkgPath": "anime/src/en/miruro.js",
  },
];

// Direct MegaPlay fallback: AniKoto (site that lists MegaPlay by MAL id) and the
// constants its player ships in the clear. Read from MegaPlay's own scripts; if they
// rotate, the fallback goes empty and they have to be re-read (see anikoto.js).
var MEGAPLAY_ENC_KEY = "i?LMTAx0Q6,:}50U";              // padded to 32 bytes
var MEGAPLAY_ENC_IV = "W0;27ToaUpl_P%'c";               // 16 bytes
var MEGAPLAY_CDN_SECRET = "MpCdnT0k3n!9f2K#xQ7vL5mR8wN1pY4s";
// The player signs for 90 seconds, which is fine when the page re-signs on every
// request. An extension hands the URL over once, so sign for long enough that a
// paused episode still resumes.
var MEGAPLAY_TOKEN_TTL = 21600;
var AK_BASE = "https://anikototv.bz";

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
  }

  get ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36";
  }

  pref(key) {
    return new SharedPreferences().get(key);
  }

  // ── AniList GraphQL ────────────────────────────────────────────────────────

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
    var lang = this.pref("miruro_lang") || "english";
    return t[lang] || t.english || t.romaji || t.native || "Unknown";
  }

  mediaToItem(m) {
    return {
      name: this.preferredTitle(m.title),
      link: "https://www.miruro.to/info/" + m.id,
      imageUrl: (m.coverImage && m.coverImage.large) || "",
    };
  }

  // ── Browse ─────────────────────────────────────────────────────────────────

  async getPopular(page) {
    try {
      var n = page || 1;
      var d = await this.anilist("{Page(page:" + n + ",perPage:20){pageInfo{hasNextPage}media(sort:[POPULARITY_DESC],type:ANIME,isAdult:false){id title{romaji english}coverImage{large}}}}");
      var pg = d.Page || {};
      var self = this;
      return { list: (pg.media || []).map(function(m) { return self.mediaToItem(m); }), hasNextPage: !!(pg.pageInfo && pg.pageInfo.hasNextPage) };
    } catch (e) { return { list: [], hasNextPage: false }; }
  }

  async getLatestUpdates(page) {
    try {
      var n = page || 1;
      var d = await this.anilist(
        "query($p:Int){Page(page:$p,perPage:40){pageInfo{hasNextPage}airingSchedules(notYetAired:false,sort:[TIME_DESC]){media{id title{romaji english}coverImage{large}}}}}",
        { p: n }
      );
      var pg = d.Page || {};
      var seen = {};
      var list = [];
      var self = this;
      var schedules = pg.airingSchedules || [];
      for (var i = 0; i < schedules.length; i++) {
        var m = schedules[i].media;
        if (m && !seen[m.id]) {
          seen[m.id] = true;
          list.push(self.mediaToItem(m));
          if (list.length >= 20) break;
        }
      }
      return { list: list, hasNextPage: !!(pg.pageInfo && pg.pageInfo.hasNextPage) };
    } catch (e) { return { list: [], hasNextPage: false }; }
  }

  async search(query, page, filters) {
    try {
      var n = page || 1;
      var conds = ["type:ANIME", "isAdult:false"], args = "$p:Int,$n:Int", vars = { p: n, n: 20 };
      if (query && query.length) { conds.push("search:$q"); args += ",$q:String"; vars.q = query; }
      else { conds.push("sort:TRENDING_DESC"); }
      if (filters && Array.isArray(filters)) {
        for (var fi = 0; fi < filters.length; fi++) {
          var f = filters[fi];
          if (f.type_name === "SelectFilter" && f.state > 0) {
            var v = f.values[f.state].value;
            if (f.name === "Season" && v) { conds.push("season:$season"); args += ",$season:MediaSeason"; vars.season = v; }
            else if (f.name === "Format" && v) { conds.push("format:$format"); args += ",$format:MediaFormat"; vars.format = v; }
            else if (f.name === "Status" && v) { conds.push("status:$status"); args += ",$status:MediaStatus"; vars.status = v; }
            else if (f.name === "Year"   && v) { conds.push("seasonYear:$yr"); args += ",$yr:Int"; vars.yr = parseInt(v); }
            else if (f.name === "Sort"   && v) { conds.push("sort:[$sort]"); args += ",$sort:[MediaSort]"; vars.sort = [v]; }
          } else if (f.type_name === "GroupFilter") {
            var genres = [], gs = f.state || [];
            for (var gi = 0; gi < gs.length; gi++) if (gs[gi].state === true) genres.push(gs[gi].value);
            if (genres.length) { conds.push("genre_in:$genres"); args += ",$genres:[String]"; vars.genres = genres; }
          }
        }
      }
      var q = "query(" + args + "){Page(page:$p,perPage:$n){pageInfo{hasNextPage}media(" + conds.join(",") + "){id title{romaji english}coverImage{large}}}}";
      var d = await this.anilist(q, vars);
      var pg = d.Page || {};
      var self = this;
      return { list: (pg.media || []).map(function(m) { return self.mediaToItem(m); }), hasNextPage: !!(pg.pageInfo && pg.pageInfo.hasNextPage) };
    } catch (e) { return { list: [], hasNextPage: false }; }
  }

  // ── Detail ─────────────────────────────────────────────────────────────────

  async getDetail(url) {
    var id = parseInt(url, 10);
    if (!id) { var m2 = url.match(/(\d+)/); id = m2 ? parseInt(m2[1], 10) : 0; }
    if (!id) throw new Error("cannot parse AniList ID from: " + url);

    var _d = await this.anilist(
      "{Media(id:" + id + ",type:ANIME){" +
        "id idMal title{romaji english native} coverImage{large extraLarge}" +
        " description status episodes nextAiringEpisode{episode} genres" +
      "}}"
    );
    var m = _d.Media || null;

    var statusMap = { RELEASING: 0, FINISHED: 1, NOT_YET_RELEASED: 4, CANCELLED: 5, HIATUS: 5 };
    var status = m ? (statusMap[m.status] !== undefined ? statusMap[m.status] : 5) : 5;

    var epCount = 0;
    if (m) {
      if (m.status === "RELEASING") {
        epCount = (m.nextAiringEpisode && m.nextAiringEpisode.episode > 1)
          ? m.nextAiringEpisode.episode - 1 : (m.episodes || 0);
      } else {
        epCount = m.episodes || 0;
      }
    }

    // Sub/Dub availability per episode, from AniKoto's episode list (AniList has no
    // dub data). Best effort: a miss only means no badge, never a failed detail page.
    var avail = null;
    if (epCount > 0) {
      try {
        var found = await this._akFind(id);
        if (found) avail = found.eps || await this._akEpisodes(found.animeId, found.slug);
      } catch (e) { avail = null; }
    }

    var split = this.pref("miruro_split") === true;
    var chapters = [];
    for (var i = 1; i <= epCount; i++) {
      var a = avail && avail[String(i)];
      var badge = a ? (a.sub && a.dub ? "Sub · Dub" : a.dub ? "Dub" : a.sub ? "Sub" : "") : "";
      var epUrl = "https://www.miruro.to/watch/" + id + "/" + i;
      if (split && a && a.dub && a.sub) {
        // Dub is pushed first because the list is reversed below, which puts Sub on top.
        // The Sub chapter keeps the plain link, so existing watch progress stays on it.
        chapters.push({ name: "Episode " + i + " (Dub)", url: epUrl + "?dub=1", scanlator: "Dub", isFiller: false });
        chapters.push({ name: "Episode " + i, url: epUrl, scanlator: "Sub", isFiller: false });
      } else if (split && a && a.dub && !a.sub) {
        chapters.push({ name: "Episode " + i, url: epUrl + "?dub=1", scanlator: "Dub", isFiller: false });
      } else {
        chapters.push({ name: "Episode " + i, url: epUrl, scanlator: split ? (a && a.sub ? "Sub" : "") : badge, isFiller: false });
      }
    }
    if (!chapters.length) {
      chapters.push({ name: "No episodes available", url: "n/a", isFiller: false });
    }
    chapters.reverse();

    return {
      name:        m ? this.preferredTitle(m.title) : "Unknown",
      imageUrl:    m && m.coverImage ? (m.coverImage.extraLarge || m.coverImage.large || "") : "",
      description: m && m.description ? m.description.replace(/<[^>]+>/g, "") : "",
      genre:       m && m.genres ? m.genres : [],
      status:      status,
      link:        "https://www.miruro.to/info/" + id,
      chapters:    chapters,
    };
  }

  // ── HLS playlist resolver ──────────────────────────────────────────────────

  async resolveMasterPlaylist(masterUrl, headers) {
    try {
      var res = await this.client.get(masterUrl, headers);
      var body = (res && res.body) || "";
      if (body.indexOf("#EXT-X-STREAM-INF") < 0) return [];
      var base = masterUrl.substring(0, masterUrl.lastIndexOf("/") + 1);
      var variants = [];
      var lines = body.split("\n");
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
        var resMatch = line.match(/RESOLUTION=\d+x(\d+)/);
        var quality = resMatch ? resMatch[1] + "p" : "auto";
        for (var j = i + 1; j < lines.length; j++) {
          var u = lines[j].trim();
          if (!u || u.charAt(0) === "#") continue;
          variants.push({ url: u.indexOf("http") === 0 ? u : base + u, quality: quality });
          break;
        }
      }
      variants.sort(function(a, b) { return (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0); });

      // Newer shows (Blue Box S2) deliver the sound as a separate rendition:
      //   #EXT-X-MEDIA:TYPE=AUDIO,...,DEFAULT=YES,URI="https://.../audio/ja/index.m3u8"
      // and the video variants carry no audio at all, so a variant URL played on
      // its own is a silent video. Collect those renditions (default first) so the
      // caller can hand them to the app as external `audios`.
      var wantGroup = body.match(/#EXT-X-STREAM-INF:[^\n]*AUDIO="([^"]+)"/i);
      wantGroup = wantGroup ? wantGroup[1] : "";
      var def = [], rest = [];
      for (var k = 0; k < lines.length; k++) {
        var ml = lines[k].trim();
        if (!/^#EXT-X-MEDIA:/i.test(ml) || !/TYPE=AUDIO/i.test(ml)) continue;
        var uriM = ml.match(/URI="([^"]+)"/i);
        if (!uriM) continue; // no URI = audio is muxed into the variant
        var grp = ml.match(/GROUP-ID="([^"]*)"/i);
        if (wantGroup && grp && grp[1] !== wantGroup) continue;
        var nm = ml.match(/NAME="([^"]*)"/i);
        var lg = ml.match(/LANGUAGE="([^"]*)"/i);
        var entry = {
          file: uriM[1].indexOf("http") === 0 ? uriM[1] : base + uriM[1],
          label: (nm && nm[1]) || (lg && lg[1]) || ("Audio " + (def.length + rest.length + 1)),
        };
        if (/DEFAULT=YES/i.test(ml)) def.push(entry); else rest.push(entry);
      }
      variants.audios = def.concat(rest);
      return variants;
    } catch (e) { return []; }
  }

  // ── miruro.to catalog API (NOT wired up: Cloudflare 403s the app's client) ──
  //
  // Kept for reference. As of 2026-12-07 www.miruro.to/api/v1 answers the app's
  // HTTP client with a Cloudflare "Attention Required" block page, though a real
  // browser gets 200. It offers kickassanime (13 subtitle languages) and icarus
  // (11) beside anikoto (= MegaPlay, 3). Re-enable by calling siteStreams() from
  // getVideoList and adding the two providers to the miruro_servers preference.
  //
  // The site's /api/v1 answers with application/octet-stream: the JSON is gzipped
  // and then XORed with the repeating key "miruro/catalog". The app's Client hands
  // a charset-less body back as Latin-1, so one char == one byte and we can undo
  // both layers from res.body. Needs a pure-JS inflate (no DecompressionStream here).

  _inflateRaw(src, pos) {
    var out = [], bitBuf = 0, bitCnt = 0;
    function bits(n) {
      while (bitCnt < n) {
        if (pos >= src.length) throw new Error("inflate: out of data");
        bitBuf |= src[pos++] << bitCnt; bitCnt += 8;
      }
      var v = bitBuf & ((1 << n) - 1);
      bitBuf >>>= n; bitCnt -= n;
      return v;
    }
    function build(lengths, n) {
      var count = [], offs = [], symbol = [], i;
      for (i = 0; i < 16; i++) count[i] = 0;
      for (i = 0; i < n; i++) count[lengths[i]]++;
      offs[1] = 0;
      for (i = 1; i < 15; i++) offs[i + 1] = offs[i] + count[i];
      for (i = 0; i < n; i++) if (lengths[i] !== 0) symbol[offs[lengths[i]]++] = i;
      return { count: count, symbol: symbol };
    }
    function decode(h) {
      var code = 0, first = 0, index = 0;
      for (var len = 1; len <= 15; len++) {
        code |= bits(1);
        var c = h.count[len];
        if (code - c < first) return h.symbol[index + (code - first)];
        index += c; first += c; first <<= 1; code <<= 1;
      }
      throw new Error("inflate: bad code");
    }
    var LBASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
    var LEXT  = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
    var DBASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
    var DEXT  = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
    var CLORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];

    function codes(lh, dh) {
      for (;;) {
        var sym = decode(lh);
        if (sym < 256) { out.push(sym); continue; }
        if (sym === 256) return;
        sym -= 257;
        if (sym >= 29) throw new Error("inflate: bad length");
        var len = LBASE[sym] + bits(LEXT[sym]);
        var ds = decode(dh);
        if (ds >= 30) throw new Error("inflate: bad distance");
        var dist = DBASE[ds] + bits(DEXT[ds]);
        if (dist > out.length) throw new Error("inflate: distance too far");
        var from = out.length - dist;
        for (var k = 0; k < len; k++) out.push(out[from + k]);
      }
    }

    var last, i;
    do {
      last = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitBuf = 0; bitCnt = 0;
        var blen = src[pos] | (src[pos + 1] << 8);
        pos += 4;
        for (i = 0; i < blen; i++) out.push(src[pos++]);
      } else if (type === 1) {
        var fl = [];
        for (i = 0; i < 144; i++) fl[i] = 8;
        for (; i < 256; i++) fl[i] = 9;
        for (; i < 280; i++) fl[i] = 7;
        for (; i < 288; i++) fl[i] = 8;
        var fd = [];
        for (i = 0; i < 30; i++) fd[i] = 5;
        codes(build(fl, 288), build(fd, 30));
      } else if (type === 2) {
        var nlen = bits(5) + 257, ndist = bits(5) + 1, ncode = bits(4) + 4;
        var lengths = [];
        for (i = 0; i < 19; i++) lengths[i] = 0;
        for (i = 0; i < ncode; i++) lengths[CLORDER[i]] = bits(3);
        var clh = build(lengths, 19);
        var all = [];
        while (all.length < nlen + ndist) {
          var s = decode(clh);
          if (s < 16) { all.push(s); }
          else {
            var prev = 0, rep;
            if (s === 16) { prev = all[all.length - 1]; rep = 3 + bits(2); }
            else if (s === 17) { rep = 3 + bits(3); }
            else { rep = 11 + bits(7); }
            for (var r = 0; r < rep; r++) all.push(prev);
          }
        }
        codes(build(all.slice(0, nlen), nlen), build(all.slice(nlen), ndist));
      } else {
        throw new Error("inflate: bad block");
      }
    } while (!last);
    return out;
  }

  _utf8(bytes) {
    var s = "", i = 0, n = bytes.length;
    while (i < n) {
      var c = bytes[i++];
      if (c < 0x80) { s += String.fromCharCode(c); }
      else if (c < 0xe0) { s += String.fromCharCode(((c & 0x1f) << 6) | (bytes[i++] & 0x3f)); }
      else if (c < 0xf0) { s += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)); }
      else {
        var cp = ((c & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
        cp -= 0x10000;
        s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    }
    return s;
  }

  // Turn a miruro /api/v1 response body into an object. Plain JSON passes through.
  _catalogDecode(body) {
    if (!body) return null;
    var first = body.charAt(0);
    if (first === "{" || first === "[") return JSON.parse(body);
    var key = "miruro/catalog", b = [];
    for (var i = 0; i < body.length; i++) b.push((body.charCodeAt(i) & 0xff) ^ key.charCodeAt(i % key.length));
    if (b[0] !== 0x1f || b[1] !== 0x8b) throw new Error("catalog: not gzip");
    var p = 10, flg = b[3];
    if (flg & 4) p += 2 + (b[p] | (b[p + 1] << 8));
    if (flg & 8) { while (b[p++] !== 0); }
    if (flg & 16) { while (b[p++] !== 0); }
    if (flg & 2) p += 2;
    return JSON.parse(this._utf8(this._inflateRaw(b, p)));
  }

  async _catalogGet(path) {
    var res = await this.client.get("https://www.miruro.to/api/v1" + path, {
      "User-Agent": this.ua, "Referer": "https://www.miruro.to/", "Accept": "*/*",
    });
    if (!res || res.statusCode !== 200) return null;
    return this._catalogDecode(res.body);
  }

  // Streams + subtitles for one episode from the site's own providers.
  // `wanted` is the subset of ["kickassanime","icarus"] the user enabled.
  async siteStreams(anilistId, num, type, wanted, label) {
    var out = [];
    try {
      var found = await this._catalogGet("/anime?anilist_id_in=" + anilistId + "&limit=100");
      var siteId = found && found.data && found.data[0] && found.data[0].id;
      if (!siteId) return out;
      var play = await this._catalogGet("/anime/" + siteId + "/episodes/" + num + "/play");
      if (!play || !play.tracks) return out;
      var nice = { kickassanime: "KickAss", icarus: "Icarus" };
      for (var ti = 0; ti < play.tracks.length; ti++) {
        var tr = play.tracks[ti];
        // soft-sub ("ssub") is the sub we want; the plain "sub" track is hard-subbed.
        if (!(tr.track === type || (type === "sub" && tr.track === "ssub"))) continue;
        for (var pi = 0; pi < tr.providers.length; pi++) {
          var pv = tr.providers[pi];
          if (wanted.indexOf(pv.provider) < 0) continue;
          var subs = [];
          var raw = pv.subtitles || [];
          for (var si = 0; si < raw.length; si++) {
            if (!raw[si].file) continue;
            subs.push({ file: raw[si].file, label: raw[si].label || raw[si].language || "Unknown", default: false });
          }
          // English first and default, like the other servers.
          subs.sort(function(a, b) {
            var ea = /^English$/.test(a.label) ? 0 : /^English/.test(a.label) ? 1 : 2;
            var eb = /^English$/.test(b.label) ? 0 : /^English/.test(b.label) ? 1 : 2;
            return ea - eb;
          });
          if (type === "sub" && subs.length) subs[0].default = true;
          var servers = pv.servers || [];
          for (var vi = 0; vi < servers.length; vi++) {
            var sv = servers[vi], st = sv.streams || [];
            if (!st.length || !st[0].url) continue;
            var hdr = { "User-Agent": this.ua };
            var sh = sv.headers || {};
            for (var hk in sh) hdr[hk] = sh[hk];
            out.push({
              url: st[0].url, originalUrl: st[0].url,
              quality: label(sv.server + " [" + type.toUpperCase() + " · " + nice[pv.provider] + "]"),
              headers: hdr, subtitles: subs,
            });
          }
        }
      }
    } catch (e) {}
    return out;
  }

  // ── Video list ─────────────────────────────────────────────────────────────

  async getVideoList(url) {
    if (!url || url === "n/a") return [];
    var id, num;
    var wantDub = /[?&]dub=1/.test(url);
    if (url.charAt(0) === "{") {
      try { var info = JSON.parse(url); id = info.animeId; num = info.num; wantDub = !!info.dub; } catch (e) { return []; }
    } else {
      var parts = url.replace(/[?#].*$/, "").split("/");
      num = parseInt(parts.pop(), 10);
      id = parseInt(parts.pop(), 10);
    }
    if (!id || !num) return [];

    var audioList = this.pref("miruro_audio");
    if (!audioList || !audioList.length) audioList = ["sub"];
    // "Sub and Dub as separate episodes": each chapter plays ONE version. The app keeps
    // the audio track you last used when you switch quality entries inside the player,
    // so Sub and Dub in one list cannot reliably start in their own language.
    if (this.pref("miruro_split") === true) audioList = [wantDub ? "dub" : "sub"];

    var streams = [];
    var self = this;
    var seenLabels = {};
    // On unless switched off. The key is "miruro_intro_outro", not the v6.3.9 key
    // "miruro_chapters": the app stores a checkbox's default the first time it sees it,
    // so anyone who opened the settings on v6.3.9 has "off" saved under the old name.
    // A key the app does not know yet throws, which also means "on".
    var wantChap = true;
    try { wantChap = this.pref("miruro_intro_outro") !== false; } catch (e) {}

    // A provider can return several mirrors at the same resolution; number the
    // repeats so the picker never shows two identical entries.
    function label(text) {
      seenLabels[text] = (seenLabels[text] || 0) + 1;
      return seenLabels[text] > 1 ? text + " #" + seenLabels[text] : text;
    }

    // Which upstream servers to query, from the "Servers" multi-select.
    // Order here is fixed regardless of selection order: megaplay first, so its
    // entries head the list and keep auto-play + the default subtitle track.
    // megaplay and animegg are the only two that work — see getSourcePreferences.
    var enabled = this.pref("miruro_servers");
    if (!enabled || !enabled.length) enabled = ["megaplay"];
    var providers = [];
    var known = ["megaplay", "animegg"];
    for (var ki = 0; ki < known.length; ki++) {
      if (enabled.indexOf(known[ki]) >= 0) providers.push(known[ki]);
    }
    if (!providers.length) providers = ["megaplay"];

    for (var pi = 0; pi < providers.length; pi++) {
      var provider = providers[pi];
      try {
        var data = null;
        // core.justanime.to can hang for minutes (30 s on Windows, 2-3 min on iOS)
        // before failing, and the app ignores a shorter timeout. So MegaPlay is also
        // fetched directly, and whichever answers first wins. When the direct one
        // wins, the outage is remembered for a few minutes and later episodes skip
        // core altogether. animegg only exists behind core.
        var coreSkip = this._coreRecentlyDown();
        if (coreSkip) {
          if (provider === "megaplay") data = await this.directMegaplay(id, num, audioList);
        } else {
          var jobs = [this._coreWatch(id, num, provider)];
          if (provider === "megaplay") jobs.push(this.directMegaplay(id, num, audioList));
          var won = await this._firstGood(jobs);
          if (won) {
            data = won.v;
            if (won.i === 1) this._markCore(true);   // direct beat core
            else this._markCore(false);
          }
        }
        if (!data || data.error) continue;

        for (var ti = 0; ti < audioList.length; ti++) {
          var type = audioList[ti];
          var typeData = data[type];
          if (!typeData || !Array.isArray(typeData.sources)) continue;

          var typeHdrs = typeData.headers || {};
          var segs = wantChap ? this._chapterSegs(typeData.intro, typeData.outro) : null;

          var subtitles = [];
          var tracks = typeData.subtitles || typeData.tracks || [];
          for (var sti = 0; sti < tracks.length; sti++) {
            var track = tracks[sti];
            var tUrl = track.file || track.src || track.url;
            if (tUrl && (track.kind === "captions" || track.kind === "subtitles" || !track.kind)) {
              subtitles.push({ file: tUrl, label: track.label || "Unknown", default: !!(track.default || track.isDefault) });
            }
          }
          subtitles = this._orderSubs(subtitles, this._subLang(type === "dub" ? "miruro_sub_lang_dub" : "miruro_sub_lang_sub", "english"));
          if (type === "sub" && subtitles.length > 0 && !subtitles.some(function(s) { return s.default; })) {
            subtitles[0].default = true;
          }

          var sources = typeData.sources.slice();
          if (provider !== "megaplay") {
            sources.sort(function(a, b) { return (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0); });
          }
          for (var si = 0; si < sources.length; si++) {
            var s = sources[si];
            var streamUrl = s.url || s.file;
            if (!streamUrl) continue;
            // Same layout as AniWave: "1080p - MegaPlay [Sub]", Sub entries first, then Dub.
            var typeTitle = type === "dub" ? "Dub" : "Sub";
            var srcTitle = provider === "megaplay" ? (s.tag === "vidplay" ? "VidPlay" : "MegaPlay") : "AnimeGG";
            var mk = function(q) { return label(q + " - " + srcTitle + " [" + typeTitle + "]"); };

            // Stream headers must come from the API where it supplies them: animegg's
            // CDN returns HTTP 500 for any Referer other than https://www.animegg.org/.
            var srcHdrs = s.headers || typeHdrs;
            var streamHeaders;
            if (provider === "megaplay") {
              streamHeaders = { "User-Agent": this.ua, "Referer": srcHdrs["Referer"] || "https://megaplay.buzz/" };
            } else {
              streamHeaders = { "User-Agent": this.ua, "Referer": srcHdrs["Referer"] || "https://www.animegg.org/" };
            }
            if (srcHdrs["Origin"]) streamHeaders["Origin"] = srcHdrs["Origin"];

            if (provider === "megaplay" && (s.isM3U8 || streamUrl.indexOf(".m3u8") >= 0) && (!s.quality || s.quality === "auto")) {
              var variants = await self.resolveMasterPlaylist(streamUrl, streamHeaders);
              if (variants.length > 0) {
                if (variants.audios && variants.audios.length) {
                  // Separate-audio show (Blue Box S2, Ramparts of Ice S2): the quality
                  // variants carry no sound, so each one is handed over with the audio
                  // renditions attached, the language that should play first at the
                  // head of the list. Sub puts the master's default (Japanese) first,
                  // Dub puts English first. Newer shows use ONE master for both, so the
                  // Dub entries get a throwaway query on the variant URL: the app
                  // ignores a pick whose URL equals the current one, which would make
                  // Dub 1080p unselectable from Sub 1080p. The CDN ignores the query.
                  var auds = variants.audios.slice();
                  if (type === "dub") {
                    for (var ai = 0; ai < auds.length; ai++) {
                      if (/^en/i.test(auds[ai].label || "")) { auds.unshift(auds.splice(ai, 1)[0]); break; }
                    }
                  }
                  // One entry = ONE audio language: an mpv EDL of that language's audio
                  // rendition plus the video variant. The audio is then track 1 in every
                  // entry, and the app re-applies "the last track by id" when another entry
                  // is picked, so Sub <-> Dub switches language instead of keeping the old
                  // one (same approach as 1Anime's Dub). It also keeps the player from
                  // reading all 17 renditions' worth of options and pulling audio far ahead.
                  var audFile = auds[0].file;
                  for (var qv = 0; qv < variants.length; qv++) {
                    var vu = variants[qv].url;
                    if (type === "dub" && audioList.length > 1) vu += (vu.indexOf("?") >= 0 ? "&" : "?") + "audio=dub";
                    var edl = segs
                      // chapters come from the video set only, or each mark would appear twice
                      ? "edl://!new_stream;!no_chapters;" + self._edlSet(audFile, segs) +
                        ";!new_stream;" + self._edlSet(vu, segs)
                      : "edl://!new_stream;%" + audFile.length + "%" + audFile +
                        ";!new_stream;%" + vu.length + "%" + vu;
                    streams.push({ url: edl, originalUrl: edl,
                      quality: mk(variants[qv].quality),
                      headers: streamHeaders, subtitles: subtitles });
                  }
                  continue;
                }
                for (var vi = 0; vi < variants.length; vi++) {
                  var vEdl = segs ? "edl://" + self._edlSet(variants[vi].url, segs) : "";
                  streams.push({ url: vEdl || variants[vi].url, originalUrl: vEdl || streamUrl,
                    quality: mk(variants[vi].quality),
                    headers: streamHeaders, subtitles: subtitles });
                }
                continue;
              }
            }
            var qual = s.quality || "auto";
            if (qual !== "auto" && /^\d+$/.test(qual)) qual += "p";
            var fEdl = segs && (s.isM3U8 || streamUrl.indexOf(".m3u8") >= 0) ? "edl://" + self._edlSet(streamUrl, segs) : "";
            streams.push({ url: fEdl || streamUrl, originalUrl: fEdl || streamUrl,
              quality: mk(qual === "auto" ? "Auto" : qual),
              headers: streamHeaders, subtitles: subtitles });
          }
        }
      } catch (e) {}
    }

    return streams;
  }

  // ── Subtitle language, separately for Sub and Dub ──────────────────────────
  //
  // Mangayomi starts the FIRST subtitle in the list unless the viewer set a default
  // subtitle language in the app itself (that wins over this). So the chosen language
  // is moved to the front. A plain track beats a forced / AI / SDH variant of the same
  // language, and an unmatched choice leaves the site's order alone.
  _subLang(key, fallback) {
    var v = null;
    try { v = this.pref(key); } catch (e) {}
    return v ? String(v) : fallback;
  }

  _orderSubs(subs, want) {
    if (!subs || !subs.length) return subs;
    if (want === "off") return [];
    if (!want || want === "site") return subs;
    var best = -1, bestScore = 99;
    for (var i = 0; i < subs.length; i++) {
      var lab = String(subs[i].label || "").toLowerCase();
      var odd = /forced|\bai\b|sdh|signs|songs/.test(lab);
      var score;
      if (lab === want) score = 0;
      else if (lab.indexOf(want) === 0) score = odd ? 3 : 1;
      else if (lab.indexOf(want) >= 0) score = odd ? 4 : 2;
      else continue;
      if (score < bestScore) { best = i; bestScore = score; }
    }
    if (best < 0) return subs;
    var out = subs.slice();
    var pick = out.splice(best, 1)[0];
    for (var k = 0; k < out.length; k++) out[k].default = false;
    pick.default = true;
    out.unshift(pick);
    return out;
  }

  // ── Intro / Outro chapters ─────────────────────────────────────────────────
  //
  // mpv builds a chapter list from the TITLED PARTS of an EDL, and Mangayomi's
  // chapter_titles.lua copies that list onto the scrubber (AllWish gets the same marks
  // from chapters stored inside its MKV files; HLS has none). So with the "Intro/Outro
  // chapters" setting on, a stream becomes an EDL of Episode / Intro / Episode / Outro
  // parts cut at the times the site reports. Verified in libmpv: four chapters, playback
  // crosses every boundary in sync. The first part must NOT carry start=0 (that put the
  // audio about 3 s ahead of the picture at the start).
  _chapterSegs(intro, outro) {
    var ok = function(r) { return r && isFinite(r.start) && isFinite(r.end) && r.start >= 0 && r.end > r.start; };
    var segs = [], pos = 0;
    if (ok(intro)) {
      if (intro.start > 0) segs.push({ t: "Episode", s: 0, l: intro.start });
      segs.push({ t: "Intro", s: intro.start, l: intro.end - intro.start });
      pos = intro.end;
    }
    if (ok(outro) && outro.start > pos) {
      segs.push({ t: "Episode", s: pos, l: outro.start - pos });
      segs.push({ t: "Outro", s: outro.start, l: 0 });
    } else if (segs.length) {
      segs.push({ t: "Episode", s: pos, l: 0 });
    }
    return segs.length >= 2 ? segs : null;
  }

  // The parts of one stream set, as the body of an mpv EDL.
  _edlSet(url, segs) {
    var out = [];
    for (var i = 0; i < segs.length; i++) {
      var g = segs[i];
      out.push("%" + url.length + "%" + url + (g.s > 0 ? ",start=" + g.s : "") +
               (g.l > 0 ? ",length=" + g.l : "") + ",title=" + g.t);
    }
    return out.join(";");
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

  // ---------------------------------------------------------------- crypto
  //
  // Mangayomi's QuickJS runtime has no WebCrypto and no Node crypto, so the two
  // primitives MegaPlay's player relies on are implemented here: SHA-256 (for
  // the HMAC that signs a CDN URL) and AES-256-CBC decryption (for the `enc`
  // blob that replaced the plain sources array).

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

  // ── Direct MegaPlay fallback (used when core.justanime.to is down) ─────────
  //
  // core.justanime.to is a server-side wrapper around MegaPlay. When it is down
  // (2026-12-16/17: the host accepts the connection and never answers) the same
  // streams can still be had the way the AniKoto extension gets them:
  //   AniList id -> title + MAL id -> search anikototv.bz -> the entry whose
  //   episodes carry that MAL id -> episode -> server list -> MegaPlay embed ->
  //   /stream/getSources (AES "enc" blob) -> signed master playlist.
  // The result is shaped like core.justanime.to's own answer, so the rest of
  // getVideoList treats it exactly the same.

  async _coreWatch(id, num, provider) {
    try {
      var res = await this.client.get(
        "https://core.justanime.to/api/watch/" + id + "/episode/" + num + "/" + provider,
        { "User-Agent": this.ua, "Origin": "https://justanime.to", "Referer": "https://justanime.to/", "Accept": "application/json" }
      );
      if (res && res.statusCode === 200) {
        var d = JSON.parse(res.body);
        if (d && !d.error) return d;
      }
    } catch (e) {}
    return null;
  }

  // Resolves with { v, i } for the first promise that yields a value, or null when
  // every one of them comes back empty. (No timers needed.)
  _firstGood(promises) {
    return new Promise(function(resolve) {
      var left = promises.length;
      promises.forEach(function(p, i) {
        p.then(function(v) {
          if (v) resolve({ v: v, i: i });
          else if (--left === 0) resolve(null);
        }, function() {
          if (--left === 0) resolve(null);
        });
      });
    });
  }

  _coreRecentlyDown() {
    try {
      var t = parseInt(new SharedPreferences().getString("miruro_core_down", "0") || "0", 10);
      return !!t && Date.now() - t < 600000;
    } catch (e) { return false; }
  }

  _markCore(down) {
    try {
      if (!down && !(parseInt(new SharedPreferences().getString("miruro_core_down", "0") || "0", 10))) return; // nothing to clear
      new SharedPreferences().setString("miruro_core_down", down ? String(Date.now()) : "0");
    } catch (e) {}
  }

  async _akGet(path, referer, ajax) {
    var h = { "User-Agent": this.ua, "Referer": referer || AK_BASE + "/" };
    if (ajax) {
      h["X-Requested-With"] = "XMLHttpRequest";
      h["Accept"] = "application/json, text/javascript, */*; q=0.01";
    }
    return await this.client.get(path.indexOf("http") === 0 ? path : AK_BASE + path, h);
  }

  // The episode list of one AniKoto entry: { "1": {ids, mal}, ... }.
  async _akEpisodes(animeId, slug) {
    var res = await this._akGet("/ajax/episode/list/" + animeId + "?vrf=", AK_BASE + "/watch/" + slug + "/", true);
    var data;
    try { data = JSON.parse(res.body); } catch (e) { return null; }
    if (!data || data.status !== 200 || !data.result) return null;
    var els = new Document(data.result).select("a[data-num]");
    var eps = {};
    for (var i = 0; i < els.length; i++) {
      var n = els[i].attr("data-num") || "";
      if (!n || eps[n]) continue;
      eps[n] = { ids: els[i].attr("data-ids") || "", mal: els[i].attr("data-mal") || "",
        sub: els[i].attr("data-sub") === "1", dub: els[i].attr("data-dub") === "1" };
    }
    return eps;
  }

  // Which AniKoto entry is this AniList show? Matched on MAL id, never on the
  // title alone ("Black Clover" and its second season search alike).
  async _akFind(anilistId) {
    this._akCache = this._akCache || {};
    if (this._akCache[anilistId]) return this._akCache[anilistId];
    var d = await this.anilist("query($id:Int){Media(id:$id){idMal title{romaji english}}}", { id: anilistId });
    var m = d && d.Media;
    if (!m || !m.idMal) return null;
    var wantMal = String(m.idMal);
    var titles = [];
    if (m.title && m.title.english) titles.push(m.title.english);
    if (m.title && m.title.romaji && titles.indexOf(m.title.romaji) < 0) titles.push(m.title.romaji);
    var tried = {};
    for (var ti = 0; ti < titles.length; ti++) {
      var sres;
      try { sres = await this._akGet("/filter?keyword=" + encodeURIComponent(titles[ti])); } catch (e) { continue; }
      var items = new Document((sres && sres.body) || "").select("#list-items .item");
      var cands = [];
      var titleSlug = titles[ti].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      for (var ii = 0; ii < items.length; ii++) {
        var nameEl = items[ii].selectFirst(".name");
        var href = nameEl ? (nameEl.attr("href") || "") : "";
        if (!href) { var pa = items[ii].selectFirst(".ani a, .poster a"); if (pa) href = pa.attr("href") || ""; }
        var sm = href.match(/\/watch\/([^\/?#]+)/);
        if (sm && !tried[sm[1]]) { tried[sm[1]] = true; cands.push(sm[1]); }
      }
      cands.sort(function(a, b) {
        return (a.indexOf(titleSlug) === 0 ? 0 : 1) - (b.indexOf(titleSlug) === 0 ? 0 : 1);
      });
      cands = cands.slice(0, 4);
      for (var ci = 0; ci < cands.length; ci++) {
        try {
          var wres = await this._akGet("/watch/" + cands[ci]);
          var idm = ((wres && wres.body) || "").match(/id="watch-main"[^>]*data-id="(\d+)"/);
          if (!idm) continue;
          var eps = await this._akEpisodes(idm[1], cands[ci]);
          if (!eps) continue;
          var first = eps[Object.keys(eps)[0]];
          if (first && first.mal === wantMal) {
            this._akCache[anilistId] = { slug: cands[ci], animeId: idm[1] };
            // the list was just read: hand it on so the caller need not fetch it again
            return { slug: cands[ci], animeId: idm[1], eps: eps };
          }
        } catch (e) {}
      }
    }
    return null;
  }

  // One server link -> { url (signed master), subs, referer }, or null.
  async _akResolve(linkId) {
    try {
      var sres = await this._akGet("/ajax/server?get=" + encodeURIComponent(linkId), AK_BASE + "/", true);
      var sd = JSON.parse(sres.body);
      var embed = sd && sd.result ? (typeof sd.result === "string" ? sd.result : (sd.result.url || sd.result.link || "")) : "";
      var em = embed.match(/^(https?:\/\/[^\/]+)\/(?:[^?#]*\/)?stream\/s-\d+\/(\d+)\/(?:sub|dub)/);
      if (!em) return null;
      var apiHost = em[1], srcId = em[2];
      // VidPlay (vidtube.site) is a different player with its own endpoint.
      var isVt = apiHost.indexOf("vidtube") >= 0;
      var tm = embed.match(/\/(sub|dub)(?:[?#]|$)/);
      // The id in the path is only a routing key; the real one is the page's data-id.
      var page = await this._akGet(embed, AK_BASE + "/");
      var pbody = (page && page.body) || "";
      var pm = pbody.match(/getSourcesNew\?id=(\d+)/) || pbody.match(/data-id="(\d+)"/) || pbody.match(/<title>File (\d+)/i);
      if (pm) srcId = pm[1];
      var srcUrl = isVt
        ? apiHost + "/stream/getSourcesNew?id=" + srcId + "&type=" + (tm ? tm[1] : "sub")
        : apiHost + "/stream/getSources?id=" + srcId;
      var gres = await this.client.get(srcUrl, {
        "User-Agent": this.ua, "Referer": apiHost + "/", "X-Requested-With": "XMLHttpRequest", "Accept": "application/json",
      });
      var g = JSON.parse(gres.body);
      var m3u8 = "";
      if (g.sources) {
        if (typeof g.sources === "string") m3u8 = g.sources;
        else if (g.sources.file) m3u8 = g.sources.file;
        else if (Array.isArray(g.sources) && g.sources.length) m3u8 = g.sources[0].file || g.sources[0].url || "";
      }
      if (!m3u8 && g.enc) m3u8 = this._decodeEncSources(g.enc);
      if (!m3u8) return null;
      var subs = [];
      var tr = g.tracks || [];
      for (var i = 0; i < tr.length; i++) {
        if (!tr[i] || !tr[i].file || tr[i].kind === "thumbnails") continue;
        subs.push({ file: tr[i].file, label: tr[i].label || "Unknown", kind: "captions", default: !!tr[i].default });
      }
      return { url: this._signCdnUrl(m3u8), subs: subs, referer: apiHost + "/", intro: g.intro, outro: g.outro };
    } catch (e) { return null; }
  }

  // Shaped like core.justanime.to's /api/watch answer: { sub: {...}, dub: {...} }.
  // wantTypes is the miruro_audio preference (["sub"], ["dub"], or both).
  async directMegaplay(anilistId, num, wantTypes) {
    var found = await this._akFind(anilistId);
    if (!found) return null;
    // Server link ids rotate, so the episode list is never taken from a cache.
    var eps = found.eps || await this._akEpisodes(found.animeId, found.slug);
    var ep = eps && (eps[String(num)] || eps[String(parseFloat(num))]);
    if (!ep || !ep.ids) return null;
    var lres = await this._akGet("/ajax/server/list?servers=" + ep.ids, AK_BASE + "/", true);
    var html = (lres && lres.body) || "";
    try { var pj = JSON.parse(html); if (pj && typeof pj.result === "string") html = pj.result; } catch (e) {}
    var typeEls = new Document(html).select(".type[data-type]");
    var byType = {};
    for (var t = 0; t < typeEls.length; t++) {
      var dt = typeEls[t].attr("data-type") || "";
      var lis = typeEls[t].select("li[data-link-id]");
      var entries = [];
      for (var li = 0; li < lis.length; li++) {
        entries.push({ name: (lis[li].text || "").trim(), linkId: lis[li].attr("data-link-id") || "" });
      }
      byType[dt] = entries;
    }
    // Vidstream-1 is the server core.justanime.to hands out as MegaPlay.
    var order = ["Vidstream-1", "HD-2", "Vidstream-2"];
    function rank(e) { var r = order.indexOf(e.name); return r < 0 ? order.length : r; }
    var out = {};
    for (var w = 0; w < wantTypes.length; w++) {
      var type = wantTypes[w];
      // soft sub first; hsub (burned-in) only when there is nothing else
      var list = type === "dub" ? byType["dub"] : (byType["sub"] || byType["hsub"]);
      if (!list || !list.length) continue;
      var isVp = function(e) { return /^vidplay$/i.test(e.name); };
      var vpEntry = null;
      for (var vi2 = 0; vi2 < list.length; vi2++) if (isVp(list[vi2])) { vpEntry = list[vi2]; break; }
      var mega = list.filter(function(e) { return !isVp(e); }).sort(function(a, b) { return rank(a) - rank(b); });
      var primary = null;
      for (var k = 0; k < mega.length && k < 2 && !primary; k++) {
        if (mega[k].linkId) primary = await this._akResolve(mega[k].linkId);
      }
      // VidPlay carries 1080p/720p/480p with the sound built in, so its variants
      // are real quality choices. Not every show has it.
      var vp = vpEntry && vpEntry.linkId ? await this._akResolve(vpEntry.linkId) : null;
      if (!primary && !vp) continue;
      var base = primary || vp;
      var srcs = [];
      if (primary) srcs.push({ url: primary.url, quality: "auto", isM3U8: true });
      if (vp) srcs.push({ url: vp.url, quality: "auto", isM3U8: true, tag: "vidplay", headers: { "Referer": vp.referer } });
      out[type] = { sources: srcs, subtitles: base.subs, headers: { "Referer": base.referer }, intro: base.intro, outro: base.outro };
    }
    // Newer shows: "sub" and "dub" are the same master (every audio language is a
    // rendition). Both are returned; getVideoList tells them apart by which language
    // it lists first.
    return (out.sub || out.dub) ? out : null;
  }

  // ── Filters ────────────────────────────────────────────────────────────────

  getFilterList() {
    return [
      { type_name: "SelectFilter", name: "Sort", state: 0, values: [
        { type_name: "SelectOption", name: "Trending",   value: "TRENDING_DESC"   },
        { type_name: "SelectOption", name: "Popularity", value: "POPULARITY_DESC" },
        { type_name: "SelectOption", name: "Score",      value: "SCORE_DESC"      },
        { type_name: "SelectOption", name: "Newest",     value: "START_DATE_DESC" },
      ]},
      { type_name: "SelectFilter", name: "Season", state: 0, values: [
        { type_name: "SelectOption", name: "Any",    value: ""       },
        { type_name: "SelectOption", name: "Winter", value: "WINTER" },
        { type_name: "SelectOption", name: "Spring", value: "SPRING" },
        { type_name: "SelectOption", name: "Summer", value: "SUMMER" },
        { type_name: "SelectOption", name: "Fall",   value: "FALL"   },
      ]},
      { type_name: "SelectFilter", name: "Format", state: 0, values: [
        { type_name: "SelectOption", name: "Any",     value: ""        },
        { type_name: "SelectOption", name: "TV",      value: "TV"      },
        { type_name: "SelectOption", name: "Movie",   value: "MOVIE"   },
        { type_name: "SelectOption", name: "OVA",     value: "OVA"     },
        { type_name: "SelectOption", name: "ONA",     value: "ONA"     },
        { type_name: "SelectOption", name: "Special", value: "SPECIAL" },
      ]},
      { type_name: "SelectFilter", name: "Status", state: 0, values: [
        { type_name: "SelectOption", name: "Any",           value: ""                 },
        { type_name: "SelectOption", name: "Airing",        value: "RELEASING"        },
        { type_name: "SelectOption", name: "Finished",      value: "FINISHED"         },
        { type_name: "SelectOption", name: "Not Yet Aired", value: "NOT_YET_RELEASED" },
      ]},
      { type_name: "SelectFilter", name: "Year", state: 0, values: [
        { type_name: "SelectOption", name: "Any",  value: ""     },
        { type_name: "SelectOption", name: "2026", value: "2026" },
        { type_name: "SelectOption", name: "2025", value: "2025" },
        { type_name: "SelectOption", name: "2024", value: "2024" },
        { type_name: "SelectOption", name: "2023", value: "2023" },
        { type_name: "SelectOption", name: "2022", value: "2022" },
        { type_name: "SelectOption", name: "2021", value: "2021" },
        { type_name: "SelectOption", name: "2020", value: "2020" },
      ]},
    ];
  }

  getSourcePreferences() {
    return [
      {
        key: "miruro_lang",
        listPreference: {
          title: "Title language",
          summary: "",
          valueIndex: 0,
          entries:     ["English", "Romaji", "Native"],
          entryValues: ["english", "romaji", "native"],
        },
      },
      // Only megaplay and animegg are offered because they are the only servers
      // that work. Verified 2026-09-01 against core.justanime.to: anineko 502s
      // after ~20s, animepahe 502s, and 26 other provider names 404. Miruro's own
      // pipe API (bee/ally/kiwi/...) is Cloudflare 403 outside a browser session.
      {
        key: "miruro_servers",
        multiSelectListPreference: {
          title: "Servers",
          summary: "MegaPlay: HLS, usually only 1080p. AnimeGG: MP4, adds 360p-1080p alternates but is a separate rip.",
          values:      ["megaplay"],
          entries:     ["MegaPlay (HLS)", "AnimeGG (MP4, extra qualities)"],
          entryValues: ["megaplay", "animegg"],
        },
      },
      {
        key: "miruro_audio",
        multiSelectListPreference: {
          title: "Audio type",
          summary: "",
          values:      ["sub"],
          entries:     ["Sub", "Dub"],
          entryValues: ["sub", "dub"],
        },
      },
      {
        key: "miruro_sub_lang_sub",
        listPreference: {
          title: "Subtitle language (Sub)",
          summary: "Starts with this language when the episode opens. A plain track is chosen over forced, AI or SDH ones, and nothing changes if the language is not offered. A default subtitle language set inside Mangayomi overrides this. Switching between Sub and Dub inside the player keeps your last subtitle.",
          valueIndex: 2,
          entries:     ["Site order (as listed)", "Off (no subtitles)", "English", "Spanish", "Portuguese", "French", "German", "Italian", "Russian", "Arabic", "Indonesian", "Thai", "Vietnamese", "Turkish", "Polish", "Dutch", "Chinese", "Japanese", "Korean", "Malay"],
          entryValues: ["site", "off", "english", "spanish", "portuguese", "french", "german", "italian", "russian", "arabic", "indonesian", "thai", "vietnamese", "turkish", "polish", "dutch", "chinese", "japanese", "korean", "malay"],
        },
      },
      {
        key: "miruro_sub_lang_dub",
        listPreference: {
          title: "Subtitle language (Dub)",
          summary: "Starts with this language when the episode opens. A plain track is chosen over forced, AI or SDH ones, and nothing changes if the language is not offered. A default subtitle language set inside Mangayomi overrides this. Switching between Sub and Dub inside the player keeps your last subtitle.",
          valueIndex: 2,
          entries:     ["Site order (as listed)", "Off (no subtitles)", "English", "Spanish", "Portuguese", "French", "German", "Italian", "Russian", "Arabic", "Indonesian", "Thai", "Vietnamese", "Turkish", "Polish", "Dutch", "Chinese", "Japanese", "Korean", "Malay"],
          entryValues: ["site", "off", "english", "spanish", "portuguese", "french", "german", "italian", "russian", "arabic", "indonesian", "thai", "vietnamese", "turkish", "polish", "dutch", "chinese", "japanese", "korean", "malay"],
        },
      },
      {
        key: "miruro_intro_outro",
        checkBoxPreference: {
          title: "Intro/Outro chapters in the scrubber",
          summary: "Marks the intro and outro on the seek bar when the site reports them. Plays each episode as a few joined parts: if playback misbehaves, turn it off. Episodes can't be downloaded while it is on.",
          value: true,
        },
      },
      {
        key: "miruro_split",
        checkBoxPreference: {
          title: "Sub and Dub as separate episodes",
          summary: "Lists every episode that has both twice, once per version. Opening the Dub one starts in English and the Sub one in Japanese. Mangayomi keeps your last audio choice when you switch quality entries inside the player, so this is the reliable way to get each version's own audio. Overrides Audio type. Refresh the anime after changing it.",
          value: false,
        },
      },
    ];
  }
}
