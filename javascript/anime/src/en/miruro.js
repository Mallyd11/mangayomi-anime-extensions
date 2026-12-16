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
    "version": "6.2.3",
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

    var chapters = [];
    for (var i = 1; i <= epCount; i++) {
      chapters.push({
        name: "Episode " + i,
        url: "https://www.miruro.to/watch/" + id + "/" + i,
        isFiller: false,
      });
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
    if (url.charAt(0) === "{") {
      try { var info = JSON.parse(url); id = info.animeId; num = info.num; } catch (e) { return []; }
    } else {
      var parts = url.replace(/[?#].*$/, "").split("/");
      num = parseInt(parts.pop(), 10);
      id = parseInt(parts.pop(), 10);
    }
    if (!id || !num) return [];

    var audioList = this.pref("miruro_audio");
    if (!audioList || !audioList.length) audioList = ["sub"];

    var streams = [];
    var self = this;
    var seenLabels = {};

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
        var res = await this.client.get(
          "https://core.justanime.to/api/watch/" + id + "/episode/" + num + "/" + provider,
          { "User-Agent": this.ua, "Origin": "https://justanime.to", "Referer": "https://justanime.to/", "Accept": "application/json" }
        );
        if (!res || res.statusCode !== 200) continue;
        var data = JSON.parse(res.body);
        if (!data || data.error) continue;

        for (var ti = 0; ti < audioList.length; ti++) {
          var type = audioList[ti];
          var typeData = data[type];
          if (!typeData || !Array.isArray(typeData.sources)) continue;

          var typeHdrs = typeData.headers || {};

          var subtitles = [];
          var tracks = typeData.subtitles || typeData.tracks || [];
          for (var sti = 0; sti < tracks.length; sti++) {
            var track = tracks[sti];
            var tUrl = track.file || track.src || track.url;
            if (tUrl && (track.kind === "captions" || track.kind === "subtitles" || !track.kind)) {
              subtitles.push({ file: tUrl, label: track.label || "Unknown", default: !!(track.default || track.isDefault) });
            }
          }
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
                  // Separate-audio show (Blue Box S2): hand over the MASTER, not
                  // per-quality variants. Variants are silent, and attaching the
                  // rendition as external `audios` breaks Sub<->Dub: the app
                  // re-applies the last chosen audio track on every stream switch,
                  // so the first entry's Japanese file would be re-applied over the
                  // dub, and the external track kept playing after the episode was
                  // closed. In a master the audio is mpv's own track id 1, which
                  // is "this stream's language" in both the sub and the dub master.
                  // mpv picks the best variant by itself.
                  streams.push({ url: streamUrl, originalUrl: streamUrl,
                    quality: label("Auto [" + type.toUpperCase() + " · mega]"),
                    headers: streamHeaders, subtitles: subtitles });
                  continue;
                }
                for (var vi = 0; vi < variants.length; vi++) {
                  streams.push({ url: variants[vi].url, originalUrl: streamUrl,
                    quality: label(variants[vi].quality + " [" + type.toUpperCase() + " · mega]"),
                    headers: streamHeaders, subtitles: subtitles });
                }
                continue;
              }
            }
            var qual = s.quality || "auto";
            if (qual !== "auto" && /^\d+$/.test(qual)) qual += "p";
            streams.push({ url: streamUrl, originalUrl: streamUrl,
              quality: label(qual + " [" + type.toUpperCase() + " · " + provider + "]"),
              headers: streamHeaders, subtitles: subtitles });
          }
        }
      } catch (e) {}
    }

    return streams;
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
    ];
  }
}
