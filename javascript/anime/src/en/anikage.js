const mangayomiSources = [
  {
    "name": "Anikage",
    "id": 1914837265,
    "lang": "en",
    "baseUrl": "https://anikage.cc",
    "iconUrl": "https://anikage.cc/apple-touch-icon.png",
    "typeSource": "single",
    "itemType": 1,
    "version": "0.1.0",
    "pkgPath": "anime/src/en/anikage.js",
    "isManga": false,
    "isNsfw": false,
    "hasCloudflare": false,
    "isFullData": false,
    "appMinVerReq": "0.5.0",
    "sourceCodeUrl": "https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/refs/heads/main/javascript/anime/src/en/anikage.js",
    "dateFormat": "",
    "dateFormatLocale": "",
    "additionalParams": "",
    "sourceCodeLanguage": 1,
    "notes": "",
  },
];

// anikage.cc is a SvelteKit app over an open JSON API at /api/media/anime/*, keyed by
// a 10-character slug (the same slug as the site's /anime/info/{slug} pages):
//   /browse?search=&sort=&genres=&format=&status=&page=&limit=  → {data, hasNext}
//   /{slug}                                                      → {anime:{…}}
//   /{slug}/episodes                                             → [{number,title,airDate,image}]
//   /{slug}/episodes/{n}/servers                                 → server list (koto, rai, …)
//   /{slug}/episodes/{n}/sources?provider=&lang=sub|dub&server=  → opaque tokens
// The tokens are not URLs: the site's player prepends its media proxy,
//   https://og.bakayaro.live/m3u8/{token}   (HLS playlists)
//   https://og.bakayaro.live/stream/{token} (subtitles, segments)
// and that proxy answers "forbidden origin" unless the request carries
// Referer: https://anikage.cc/ — so every stream/subtitle entry sends it.
// The other servers are embeds (vidcloud.se, ani.pm, …) or dead; only the two that
// return playable tokens are offered.
var PROXY = "https://og.bakayaro.live";

var SERVERS = ["koto", "rai"];
var SERVER_LABELS = { koto: "Koto", rai: "Rai" };

var GENRES = [
  "Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror",
  "Mahou Shoujo", "Mecha", "Music", "Mystery", "Psychological", "Romance",
  "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Thriller",
];

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
  }

  get ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
  }

  // The app calls getHeaders(url) as a method for every cover image, so this
  // must stay a method, not a getter.
  getHeaders(url) {
    return {
      "User-Agent": this.ua,
      "Referer": this.source.baseUrl + "/",
    };
  }

  // What the media proxy needs on every request (playlists, segments, subtitles).
  get mediaHeaders() {
    return {
      "User-Agent": this.ua,
      "Referer": this.source.baseUrl + "/",
    };
  }

  pref(key, fallback) {
    try {
      var v = new SharedPreferences().get(key);
      return v === undefined || v === null || v === "" ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  async api(path) {
    var url = this.source.baseUrl + "/api/media" + path;
    var headers = this.getHeaders(url);
    headers["Accept"] = "application/json";
    var res = await this.client.get(url, headers);
    if (res.statusCode !== 200) throw new Error("Anikage API HTTP " + res.statusCode + " for " + path.split("?")[0]);
    return JSON.parse(res.body);
  }

  // ── Browse ──────────────────────────────────────────────────────────────────

  parseItems(items) {
    var list = [];
    var seen = {};
    for (var i = 0; i < (items || []).length; i++) {
      var it = items[i];
      if (!it || !it.slug || seen[it.slug]) continue;
      seen[it.slug] = true;
      var t = it.title || {};
      var c = it.coverImage || {};
      list.push({
        name: t.english || t.romaji || t.native || it.slug,
        imageUrl: c.extraLarge || c.large || c.medium || "",
        link: it.slug,
      });
    }
    return list;
  }

  async browse(params, page) {
    params.push("page=" + page);
    params.push("limit=24");
    var j = await this.api("/anime/browse?" + params.join("&"));
    return { list: this.parseItems(j.data), hasNextPage: j.hasNext === true };
  }

  get supportsLatest() {
    return true;
  }

  async getPopular(page) {
    return await this.browse(["sort=trending"], page);
  }

  // Airing shows, most recently updated first.
  async getLatestUpdates(page) {
    return await this.browse(["sort=updated", "status=RELEASING"], page);
  }

  async search(query, page, filters) {
    // Filters come back positionally (the app keeps only type_name/name/state/
    // values): 0 Sort, 1 Format, 2 Status, 3 Genres — see getFilterList().
    var f = filters || [];
    var pick = function (i) {
      var x = f[i];
      if (!x || !x.values || typeof x.state !== "number") return "";
      var o = x.values[x.state];
      return o ? o.value : "";
    };
    var params = [];
    var q = (query || "").trim();
    if (q) params.push("search=" + encodeURIComponent(q));
    var sort = pick(0) || (q ? "" : "popularity");
    if (sort) params.push("sort=" + sort);
    if (pick(1)) params.push("format=" + pick(1));
    if (pick(2)) params.push("status=" + pick(2));
    var genres = [];
    var gs = f[3] && Array.isArray(f[3].state) ? f[3].state : [];
    for (var g = 0; g < gs.length; g++) {
      if (gs[g] && gs[g].state) genres.push(encodeURIComponent(gs[g].value));
    }
    if (genres.length) params.push("genres=" + genres.join(","));
    return await this.browse(params, page);
  }

  // ── Detail ──────────────────────────────────────────────────────────────────

  statusCode(s) {
    var t = (s || "").toLowerCase();
    if (t.includes("releasing")) return 0;
    if (t.includes("finished")) return 1;
    if (t.includes("not_yet") || t.includes("not yet")) return 4;
    if (t.includes("cancel")) return 3;
    return 5;
  }

  async getDetail(url) {
    var slug = String(url || "").replace(/^.*\/anime\/(?:info|watch)\//, "").replace(/[/?#].*$/, "");
    var info = await this.api("/anime/" + encodeURIComponent(slug));
    var a = info.anime || {};
    var eps = await this.api("/anime/" + encodeURIComponent(slug) + "/episodes");

    var chapters = [];
    for (var i = 0; i < (eps || []).length; i++) {
      var ep = eps[i];
      if (ep.number === undefined || ep.number === null) continue;
      var title = (ep.title || "").trim();
      var name = "Episode " + ep.number;
      if (title && title !== name) name += ": " + title;
      var ch = { name: name, url: slug + "|" + ep.number };
      if (ep.airDate) {
        var t = Date.parse(ep.airDate);
        if (!isNaN(t)) ch.dateUpload = String(t);
      }
      if (ep.image) ch.thumbnailUrl = ep.image;
      if (ep.isFiller) ch.scanlator = "Filler";
      chapters.push(ch);
    }
    chapters.reverse();

    var tt = a.title || {};
    var cv = a.coverImage || {};
    var description = (a.description || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").trim();
    var extra = [];
    if (a.format) extra.push(a.format);
    if (a.year) extra.push(String(a.year));
    if (tt.native) extra.push(tt.native);
    if (extra.length) description = (description ? description + "\n\n" : "") + extra.join(" · ");

    var studios = [];
    for (var s = 0; s < (a.studios || []).length; s++) {
      if (a.studios[s].isAnimationStudio) studios.push(a.studios[s].name);
    }

    return {
      name: tt.english || tt.romaji || tt.native || slug,
      imageUrl: cv.extraLarge || cv.large || cv.medium || "",
      description: description,
      genre: a.genres || [],
      author: studios.join(", "),
      status: this.statusCode(a.status),
      link: this.source.baseUrl + "/anime/info/" + slug,
      chapters: chapters,
    };
  }

  // ── Streaming ───────────────────────────────────────────────────────────────

  enabledServers() {
    var v = this.pref("anikage_servers", ["koto"]);
    var list = [];
    for (var i = 0; i < SERVERS.length; i++) {
      if (Array.isArray(v) && v.indexOf(SERVERS[i]) >= 0) list.push(SERVERS[i]);
    }
    return list.length ? list : ["koto"];
  }

  mediaUrl(token, kind) {
    if (!token) return "";
    if (/^https?:\/\//.test(token)) return token;
    return PROXY + "/" + kind + "/" + token.replace(/^\/+/, "");
  }

  // Split an HLS master into one entry per rendition, best first. A master whose
  // renditions take their audio from a separate EXT-X-MEDIA group is not split —
  // a bare variant would play silent — so it comes back empty and the master
  // itself is listed.
  async variants(masterUrl, headers) {
    var out = [];
    try {
      var res = await this.client.get(masterUrl, headers);
      var body = res.body || "";
      if (res.statusCode !== 200 || body.indexOf("#EXTM3U") < 0) return null;
      if (/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO/.test(body)) return out;
      var lines = body.split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].indexOf("#EXT-X-STREAM-INF") !== 0) continue;
        var h = (lines[i].match(/RESOLUTION=\d+x(\d+)/) || [])[1];
        var uri = "";
        for (var k = i + 1; k < lines.length; k++) {
          var l = lines[k].trim();
          if (l && l[0] !== "#") { uri = l; break; }
        }
        if (!uri) continue;
        if (!/^https?:\/\//.test(uri)) uri = this.mediaUrl(uri.replace(/^\/?(?:m3u8\/)?/, ""), "m3u8");
        out.push({ url: uri, height: h ? parseInt(h, 10) : 0 });
      }
    } catch (e) {
      return null;
    }
    out.sort(function (a, b) { return b.height - a.height; });
    return out;
  }

  // The site's own default track first: the app turns subtitles[0] on.
  buildSubtitles(subs) {
    var list = (subs || []).filter(function (s) {
      return s && s.file && String(s.kind || "").toLowerCase() !== "chapters";
    });
    list.sort(function (a, b) { return (b.default ? 1 : 0) - (a.default ? 1 : 0); });
    var self = this;
    return list.map(function (s) {
      var file = self.mediaUrl(s.file, "stream");
      var fmt = String(s.format || "").toLowerCase();
      // srt/ass tracks go through the site's own converter, as its player does.
      if (fmt === "srt" || fmt === "ass") {
        file = self.source.baseUrl + "/api/subtitle?vtt=1&url=" + encodeURIComponent(file);
      }
      return { file: file, label: s.label || "Unknown" };
    });
  }

  async serverStreams(slug, ep, server, lang, langLabel, qualityPref) {
    var j = await this.api("/anime/" + encodeURIComponent(slug) + "/episodes/" + encodeURIComponent(ep) +
      "/sources?provider=" + server + "&lang=" + lang + "&server=" + server);
    var srcs = (j.sources || []).filter(function (s) { return s && s.url; });
    if (!srcs.length) return [];
    var subtitles = this.buildSubtitles(j.subtitles);
    var headers = this.mediaHeaders;
    var out = [];
    // Rai lists four mirrors of the same stream; the first is enough.
    var master = this.mediaUrl(srcs[0].url, "m3u8");
    var list = await this.variants(master, headers);
    var tag = SERVER_LABELS[server];
    if (!list || !list.length) list = [{ url: master, height: 0 }];
    for (var v = 0; v < list.length; v++) {
      out.push({
        url: list[v].url,
        originalUrl: list[v].url,
        quality: tag + " " + (list[v].height ? list[v].height + "p" : "Auto") + " (" + langLabel + ")",
        headers: headers,
        subtitles: subtitles,
        _height: list[v].height,
        _split: list[v].height > 0,
      });
    }
    return this.sortByQuality(out, qualityPref);
  }

  async getVideoList(url) {
    var parts = String(url).split("|");
    var slug = parts[0];
    var ep = parts[1];
    if (!slug || !ep) throw new Error("Unrecognised episode link: " + url + " — refresh the show.");

    var prefLang = this.pref("anikage_pref_lang", "sub");
    var langs = prefLang === "dub" ? ["dub", "sub"] : ["sub", "dub"];
    var enabled = this.enabledServers();
    var qualityPref = parseInt(this.pref("anikage_pref_quality", "1080"), 10) || 1080;

    var streams = [];
    var lastError = null;
    for (var li = 0; li < langs.length; li++) {
      var lang = langs[li];
      var langLabel = lang === "dub" ? "Dub" : "Sub";
      for (var si = 0; si < enabled.length; si++) {
        try {
          streams = streams.concat(await this.serverStreams(slug, ep, enabled[si], lang, langLabel, qualityPref));
        } catch (e) {
          lastError = e;
        }
      }
    }

    // Nothing from the servers that are switched on: try the rest rather than
    // showing an empty list.
    if (!streams.length) {
      for (var fi = 0; fi < SERVERS.length && !streams.length; fi++) {
        if (enabled.indexOf(SERVERS[fi]) >= 0) continue;
        for (var fl = 0; fl < langs.length; fl++) {
          try {
            streams = streams.concat(await this.serverStreams(slug, ep, SERVERS[fi], langs[fl],
              langs[fl] === "dub" ? "Dub" : "Sub", qualityPref));
          } catch (e) {
            lastError = e;
          }
        }
      }
    }

    if (!streams.length) {
      var why = lastError ? String(lastError.message || lastError) : "no server has this episode";
      throw new Error("Anikage: nothing playable for episode " + ep + " (" + why + ")");
    }
    this.addDownloadEntry(streams, prefLang === "dub" ? "Dub" : "Sub");
    for (var k = 0; k < streams.length; k++) {
      delete streams[k]._height;
      delete streams[k]._split;
    }
    return streams;
  }

  // The app downloads the first entry whose originalUrl ends in .m3u8 and fetches
  // that entry's `url`. The proxy's playlist links have no extension, so a copy of
  // the best split rendition is listed with a ".m3u8" alias as its originalUrl.
  // The alias is never requested. Only a split master qualifies: the downloader
  // follows one variant and ignores EXT-X-MEDIA audio, so an audio-group encode
  // would save silent.
  addDownloadEntry(streams, langLabel) {
    var tag = "(" + langLabel + ")";
    for (var i = 0; i < streams.length; i++) {
      var s = streams[i];
      if (!s._split || s.quality.indexOf(tag) < 0) continue;
      streams.splice(i + 1, 0, {
        url: s.url,
        originalUrl: s.url + ".m3u8",
        quality: s.quality.replace(/ \(.*\)$/, "") + " " + tag + " · download",
        headers: s.headers,
        subtitles: s.subtitles,
      });
      return;
    }
  }

  // Preferred height first, then the rest from best to worst.
  sortByQuality(list, preferred) {
    return list.slice().sort(function (a, b) {
      var pa = a._height === preferred ? 1 : 0;
      var pb = b._height === preferred ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return b._height - a._height;
    });
  }

  // ── Filters & settings ─────────────────────────────────────────────────────

  getFilterList() {
    var opt = function (name, value) { return { type_name: "SelectOption", name: name, value: value }; };
    return [
      {
        type_name: "SelectFilter", name: "Sort", state: 0,
        values: [opt("Popularity", "popularity"), opt("Trending", "trending"), opt("Average score", "score"),
                 opt("Favorites", "favourites"), opt("Release date", "year"), opt("Recently updated", "updated"),
                 opt("Title", "title")],
      },
      {
        type_name: "SelectFilter", name: "Format", state: 0,
        values: [opt("Any", ""), opt("TV", "TV"), opt("TV Short", "TV_SHORT"), opt("Movie", "MOVIE"),
                 opt("Special", "SPECIAL"), opt("OVA", "OVA"), opt("ONA", "ONA"), opt("Music", "MUSIC")],
      },
      {
        type_name: "SelectFilter", name: "Status", state: 0,
        values: [opt("Any", ""), opt("Releasing", "RELEASING"), opt("Finished", "FINISHED"),
                 opt("Not yet released", "NOT_YET_RELEASED"), opt("Cancelled", "CANCELLED")],
      },
      {
        type_name: "GroupFilter", name: "Genres",
        state: GENRES.map(function (g) { return { type_name: "CheckBox", name: g, value: g }; }),
      },
    ];
  }

  getSourcePreferences() {
    return [
      {
        key: "anikage_pref_lang",
        listPreference: {
          title: "Preferred audio",
          summary: "Listed first and played by default; the other one is listed after it when the episode has it",
          valueIndex: 0,
          entries: ["Sub", "Dub"],
          entryValues: ["sub", "dub"],
        },
      },
      {
        key: "anikage_pref_quality",
        listPreference: {
          title: "Preferred quality",
          summary: "",
          valueIndex: 0,
          entries: ["1080p", "720p", "360p"],
          entryValues: ["1080", "720", "360"],
        },
      },
      {
        key: "anikage_servers",
        multiSelectListPreference: {
          title: "Servers",
          summary: "Koto is the site's default. If none of the ticked servers has an episode, the others are tried",
          entries: ["Koto", "Rai"],
          entryValues: ["koto", "rai"],
          values: ["koto"],
        },
      },
    ];
  }
}
