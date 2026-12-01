const mangayomiSources = [
  {
    "name": "NomorFlix",
    "id": 2063485917,
    "lang": "en",
    "baseUrl": "https://nomorflix.pro",
    "iconUrl": "https://nomorflix.pro/favicon-180.png",
    "typeSource": "single",
    "itemType": 1,
    "version": "0.1.0",
    "pkgPath": "anime/src/en/nomorflix.js",
    "isManga": false,
    "isNsfw": false,
    "hasCloudflare": false,
    "isFullData": false,
    "appMinVerReq": "0.5.0",
    "sourceCodeUrl": "https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/refs/heads/main/javascript/anime/src/en/nomorflix.js",
    "dateFormat": "",
    "dateFormatLocale": "",
    "additionalParams": "",
    "sourceCodeLanguage": 1,
    "notes": "",
  },
];

// NomorFlix (nomorflix.com is only a pointer page; the live site is nomorflix.pro, with
// nomorflix.cc as backup) keys every title by its AniList id. Its own catalogue calls
// (/library/*, /metadata/*) come back as an opaque encrypted blob that only the site's own
// front end decodes, so browse/search/detail come from AniList's public GraphQL API instead.
// Only playback uses the site, through the player host's open JSON endpoint:
//   {STREAM}/Gami/anime/{anilistId}/{episode}?verify=false&b=nomorflix
//     → { subtitles:[{url,lang,default}], providers:[{provider,sources:[{url,language,type}]}] }
//   language "Japanese" = sub (the master also lists an English audio rendition),
//   language "English"  = dub (not every episode has one).
//   {STREAM}/Harmonia/anime/{anilistId}/{episode}?b=nomorflix&lang=en|ja|hi|…   (extra server)
// The HLS masters live on lapdog.cfd, need no Referer, and keep their audio in separate
// EXT-X-MEDIA renditions, so a bare variant URL would play silent: every quality is listed
// as variant + `audios`, and the master itself is listed last as an "Auto" fallback.
// Subtitle urls are relative to the player host and come back as WebVTT.
var STREAM_DEFAULT = "https://streamstart.cfd";

var GENRES = [
  "Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror",
  "Mahou Shoujo", "Mecha", "Music", "Mystery", "Psychological", "Romance",
  "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Thriller",
];

var MEDIA_FIELDS = [
  "id idMal title{romaji english native}",
  "description(asHtml:false)",
  "coverImage{extraLarge large medium}",
  "bannerImage episodes format duration",
  "averageScore genres status season seasonYear",
  "nextAiringEpisode{episode}",
  "streamingEpisodes{title thumbnail}",
  "studios{nodes{name isAnimationStudio}}",
].join("\n");

var PAGE_QUERY = [
  "query PageMedia($page:Int,$perPage:Int,$search:String,$genres:[String],",
  "$format:MediaFormat,$status:MediaStatus,$sort:[MediaSort]){",
  "Page(page:$page,perPage:$perPage){",
  "pageInfo{hasNextPage}",
  "media(type:ANIME,isAdult:false,search:$search,genre_in:$genres,",
  "format:$format,status:$status,sort:$sort){",
  "id title{romaji english native} coverImage{extraLarge large medium}",
  "}}}",
].join("\n");

var DETAIL_QUERY = "query MediaDetail($id:Int){Media(id:$id,type:ANIME){" + MEDIA_FIELDS + "}}";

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
    return { "User-Agent": this.ua };
  }

  pref(key, fallback) {
    try {
      var v = new SharedPreferences().get(key);
      return v === undefined || v === null || v === "" ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  get streamHost() {
    var h = String(this.pref("nomorflix_stream_host", STREAM_DEFAULT)).trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(h)) h = "https://" + h;
    return h;
  }

  // ── AniList ─────────────────────────────────────────────────────────────────

  async gql(query, variables) {
    var res = await this.client.post(
      "https://graphql.anilist.co",
      { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": this.ua },
      { query: query, variables: variables }
    );
    if (res.statusCode !== 200) throw new Error("AniList HTTP " + res.statusCode);
    var json = JSON.parse(res.body);
    if (json.errors && json.errors.length) throw new Error(json.errors[0].message);
    return json.data;
  }

  parseMedia(media) {
    var list = [];
    (media || []).forEach(function (m) {
      var t = m.title || {};
      var name = t.english || t.romaji || t.native || "";
      if (!name || !m.id) return;
      var c = m.coverImage || {};
      list.push({ name: name, link: String(m.id), imageUrl: c.extraLarge || c.large || c.medium || "" });
    });
    return list;
  }

  async page(vars, page) {
    vars.page = page;
    vars.perPage = 24;
    var data = await this.gql(PAGE_QUERY, vars);
    var p = (data && data.Page) || {};
    return {
      list: this.parseMedia(p.media),
      hasNextPage: !!(p.pageInfo && p.pageInfo.hasNextPage),
    };
  }

  get supportsLatest() {
    return true;
  }

  async getPopular(page) {
    return await this.page({ sort: ["POPULARITY_DESC"] }, page);
  }

  async getLatestUpdates(page) {
    return await this.page({ sort: ["UPDATED_AT_DESC"], status: "RELEASING" }, page);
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
    var vars = {};
    var q = (query || "").trim();
    if (q) vars.search = q;
    vars.sort = [pick(0) || (q ? "SEARCH_MATCH" : "POPULARITY_DESC")];
    if (pick(1)) vars.format = pick(1);
    if (pick(2)) vars.status = pick(2);
    var genres = [];
    var gs = f[3] && Array.isArray(f[3].state) ? f[3].state : [];
    for (var g = 0; g < gs.length; g++) {
      if (gs[g] && gs[g].state) genres.push(gs[g].value);
    }
    if (genres.length) vars.genres = genres;
    return await this.page(vars, page);
  }

  // ── Detail ──────────────────────────────────────────────────────────────────

  statusCode(s) {
    switch ((s || "").toUpperCase()) {
      case "RELEASING": return 0;
      case "FINISHED": return 1;
      case "NOT_YET_RELEASED": return 4;
      case "CANCELLED": return 3;
      default: return 5;
    }
  }

  async getDetail(url) {
    var id = parseInt(String(url || "").replace(/^.*\//, "").replace(/[^0-9]/g, ""), 10);
    if (!id) throw new Error("Cannot read an AniList id from: " + url);
    var data = await this.gql(DETAIL_QUERY, { id: id });
    var m = (data && data.Media) || {};
    var t = m.title || {};
    var c = m.coverImage || {};

    // How many episodes exist right now: the next airing number minus one while a
    // show is releasing, else the announced total.
    var count = m.episodes || 0;
    if (m.nextAiringEpisode && m.nextAiringEpisode.episode) count = m.nextAiringEpisode.episode - 1;
    var titles = {};
    var thumbs = {};
    (m.streamingEpisodes || []).forEach(function (se) {
      var mm = String(se.title || "").match(/^Episode\s+(\d+)\s*[-:–—]\s*(.+)$/i);
      if (mm) {
        titles[mm[1]] = mm[2].trim();
        if (se.thumbnail) thumbs[mm[1]] = se.thumbnail;
      }
    });
    if (!count) {
      var seen = Object.keys(titles).map(function (k) { return parseInt(k, 10); });
      count = seen.length ? Math.max.apply(null, seen) : 0;
    }

    var chapters = [];
    for (var n = count; n >= 1; n--) {
      var name = "Episode " + n;
      if (titles[n]) name += ": " + titles[n];
      var ch = { name: name, url: id + "|" + n };
      if (thumbs[n]) ch.thumbnailUrl = thumbs[n];
      chapters.push(ch);
    }

    var description = (m.description || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").trim();
    var extra = [];
    if (m.format) extra.push(m.format);
    if (m.seasonYear) extra.push(String(m.seasonYear));
    if (t.native) extra.push(t.native);
    if (extra.length) description = (description ? description + "\n\n" : "") + extra.join(" · ");

    var studios = [];
    ((m.studios && m.studios.nodes) || []).forEach(function (s) {
      if (s.isAnimationStudio) studios.push(s.name);
    });

    return {
      name: t.english || t.romaji || t.native || String(id),
      imageUrl: c.extraLarge || c.large || c.medium || "",
      description: description,
      genre: m.genres || [],
      author: studios.join(", "),
      status: this.statusCode(m.status),
      link: this.source.baseUrl + "/#/a/" + id,
      chapters: chapters,
    };
  }

  // ── Streaming ───────────────────────────────────────────────────────────────

  async streamApi(path) {
    var url = this.streamHost + path;
    var res = await this.client.get(url, { "User-Agent": this.ua, "Accept": "application/json" });
    if (res.statusCode !== 200) throw new Error("NomorFlix HTTP " + res.statusCode + " for " + path.split("?")[0]);
    return JSON.parse(res.body);
  }

  absolute(uri, base) {
    if (/^https?:\/\//.test(uri)) return uri;
    var m = base.match(/^(https?:\/\/[^\/]+)/);
    var origin = m ? m[1] : "";
    if (uri[0] === "/") return origin + uri;
    return base.replace(/[?#].*$/, "").replace(/[^\/]*$/, "") + uri;
  }

  attr(line, name) {
    var m = line.match(new RegExp("(?:^|[:,])" + name + "=(\"([^\"]*)\"|[^,]*)"));
    return m ? (m[2] !== undefined ? m[2] : m[1]) : "";
  }

  // One HLS master → its renditions (best first) and separate audio tracks
  // (the DEFAULT one first, since the app plays audios[0] when no preference matches).
  async readMaster(masterUrl) {
    var res = await this.client.get(masterUrl, { "User-Agent": this.ua });
    var body = res.body || "";
    if (res.statusCode !== 200 || body.indexOf("#EXTM3U") < 0) return null;
    var lines = body.split(/\r?\n/);
    var audios = [];
    var variants = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (l.indexOf("#EXT-X-MEDIA") === 0 && /TYPE=AUDIO/.test(l)) {
        var uri = this.attr(l, "URI");
        if (!uri) continue;
        var name = this.attr(l, "NAME") || this.attr(l, "LANGUAGE") || "Audio";
        if (name === "Native") name = "Japanese";
        audios.push({
          file: this.absolute(uri, masterUrl),
          label: name,
          _default: /DEFAULT=YES/.test(l),
        });
      } else if (l.indexOf("#EXT-X-STREAM-INF") === 0) {
        var h = (l.match(/RESOLUTION=\d+x(\d+)/) || [])[1];
        var vu = "";
        for (var k = i + 1; k < lines.length; k++) {
          var x = lines[k].trim();
          if (x && x[0] !== "#") { vu = x; break; }
        }
        if (vu) variants.push({ url: this.absolute(vu, masterUrl), height: h ? parseInt(h, 10) : 0 });
      }
    }
    audios.sort(function (a, b) { return (b._default ? 1 : 0) - (a._default ? 1 : 0); });
    variants.sort(function (a, b) { return b.height - a.height; });
    return { audios: audios, variants: variants };
  }

  // Subtitles: English first, then the site's default track, then the rest.
  buildSubtitles(subs) {
    var base = this.streamHost;
    var list = (subs || []).filter(function (s) { return s && s.url; });
    var score = function (s) {
      var lang = String(s.lang || "");
      return (/^english/i.test(lang) ? 2 : 0) + (s.default ? 1 : 0) - (/forced|signs/i.test(lang) ? 3 : 0);
    };
    list.sort(function (a, b) { return score(b) - score(a); });
    return list.map(function (s) {
      return { file: /^https?:\/\//.test(s.url) ? s.url : base + s.url, label: s.lang || "Unknown" };
    });
  }

  // Build the entries for one audio group ("Sub" / "Dub") from the first source of its
  // providers that actually opens.
  async groupStreams(label, sources, subtitles, qualityPref) {
    var headers = { "User-Agent": this.ua };
    for (var i = 0; i < sources.length; i++) {
      var master;
      try {
        master = await this.readMaster(sources[i]);
      } catch (e) {
        master = null;
      }
      if (!master) continue;
      var out = [];
      var muxed = master.audios.length === 0;
      var audios = master.audios.map(function (a) { return { file: a.file, label: a.label }; });
      for (var v = 0; v < master.variants.length; v++) {
        var vr = master.variants[v];
        var e = {
          url: vr.url,
          originalUrl: vr.url,
          quality: label + " " + (vr.height ? vr.height + "p" : "Auto"),
          headers: headers,
          subtitles: subtitles,
          _height: vr.height,
        };
        if (!muxed) e.audios = audios;
        out.push(e);
      }
      out.sort(function (a, b) {
        var pa = a._height === qualityPref ? 1 : 0;
        var pb = b._height === qualityPref ? 1 : 0;
        if (pa !== pb) return pb - pa;
        return b._height - a._height;
      });
      // The whole master as a last resort for a build that ignores `audios`.
      out.push({
        url: sources[i],
        originalUrl: sources[i],
        quality: label + " Auto (all audio, slower start)",
        headers: headers,
        subtitles: subtitles,
        _height: 0,
      });
      return out;
    }
    return [];
  }

  async gamiGroups(id, ep) {
    var j = await this.streamApi("/Gami/anime/" + id + "/" + ep + "?verify=false&b=nomorflix");
    var groups = { sub: [], dub: [] };
    (j.providers || []).forEach(function (p) {
      (p.sources || []).forEach(function (s) {
        if (!s || !s.url) return;
        var lang = String(s.language || "").toLowerCase();
        if (lang === "english") groups.dub.push(s.url);
        else if (lang === "japanese") groups.sub.push(s.url);
      });
    });
    return { groups: groups, subtitles: this.buildSubtitles(j.subtitles) };
  }

  async harmoniaGroup(id, ep, code) {
    try {
      var j = await this.streamApi("/Harmonia/anime/" + id + "/" + ep + "?b=nomorflix&lang=" + code);
      var urls = [];
      (j.providers || []).forEach(function (p) {
        (p.sources || []).forEach(function (s) { if (s && s.url) urls.push(s.url); });
      });
      return urls;
    } catch (e) {
      return [];
    }
  }

  async getVideoList(url) {
    var parts = String(url).split("|");
    var id = parseInt(parts[0], 10);
    var ep = parseInt(parts[1], 10);
    if (!id || !ep) throw new Error("Unrecognised episode link: " + url + " — refresh the show.");

    var prefLang = this.pref("nomorflix_pref_lang", "sub");
    var qualityPref = parseInt(this.pref("nomorflix_pref_quality", "1080"), 10) || 1080;
    var servers = this.pref("nomorflix_servers", ["gami"]);
    if (!Array.isArray(servers) || !servers.length) servers = ["gami"];

    var order = prefLang === "dub" ? ["dub", "sub"] : ["sub", "dub"];
    var names = { sub: "Sub", dub: "Dub" };
    var streams = [];
    var lastError = null;

    var self = this;
    var tryGami = async function () {
      var gami;
      try {
        gami = await self.gamiGroups(id, ep);
      } catch (e) {
        lastError = e;
        return;
      }
      for (var oi = 0; oi < order.length; oi++) {
        var key = order[oi];
        if (!gami.groups[key].length) continue;
        try {
          streams = streams.concat(await self.groupStreams(names[key], gami.groups[key], gami.subtitles, qualityPref));
        } catch (e) {
          lastError = e;
        }
      }
    };
    var tryHarmonia = async function () {
      var codes = { sub: "ja", dub: "en" };
      for (var hi = 0; hi < order.length; hi++) {
        var hk = order[hi];
        var urls = await self.harmoniaGroup(id, ep, codes[hk]);
        if (!urls.length) continue;
        try {
          streams = streams.concat(await self.groupStreams("Harmonia " + names[hk], urls, [], qualityPref));
        } catch (e) {
          lastError = e;
        }
      }
    };

    var useGami = servers.indexOf("gami") >= 0;
    var useHarmonia = servers.indexOf("harmonia") >= 0;
    if (useGami) await tryGami();
    if (useHarmonia) await tryHarmonia();
    // Nothing from the ticked servers: try the other one rather than an empty list.
    if (!streams.length && !useGami) await tryGami();
    if (!streams.length && !useHarmonia) await tryHarmonia();

    if (!streams.length) {
      var why = lastError ? String(lastError.message || lastError) : "no server has this episode yet";
      throw new Error("NomorFlix: nothing playable for episode " + ep + " (" + why + ")");
    }
    for (var k = 0; k < streams.length; k++) delete streams[k]._height;
    return streams;
  }

  // ── Filters & settings ─────────────────────────────────────────────────────

  getFilterList() {
    var opt = function (name, value) { return { type_name: "SelectOption", name: name, value: value }; };
    return [
      {
        type_name: "SelectFilter", name: "Sort", state: 0,
        values: [opt("Popularity", "POPULARITY_DESC"), opt("Trending", "TRENDING_DESC"),
                 opt("Average score", "SCORE_DESC"), opt("Favorites", "FAVOURITES_DESC"),
                 opt("Newest", "START_DATE_DESC"), opt("Recently updated", "UPDATED_AT_DESC"),
                 opt("Title", "TITLE_ROMAJI")],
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
        key: "nomorflix_pref_lang",
        listPreference: {
          title: "Preferred audio",
          summary: "Listed first; the other one follows when the episode has it (dubs cover only some episodes)",
          valueIndex: 0,
          entries: ["Sub", "Dub"],
          entryValues: ["sub", "dub"],
        },
      },
      {
        key: "nomorflix_pref_quality",
        listPreference: {
          title: "Preferred quality",
          summary: "",
          valueIndex: 0,
          entries: ["1080p", "720p", "360p"],
          entryValues: ["1080", "720", "360"],
        },
      },
      {
        key: "nomorflix_servers",
        multiSelectListPreference: {
          title: "Servers",
          summary: "Gami is the site's main server (sub, dub and subtitles). Harmonia adds extra audio versions without subtitles. If nothing plays, the other one is tried",
          entries: ["Gami", "Harmonia"],
          entryValues: ["gami", "harmonia"],
          values: ["gami"],
        },
      },
      {
        key: "nomorflix_stream_host",
        editTextPreference: {
          title: "Player host (advanced)",
          summary: "Change if the site moves its player to a new domain",
          value: STREAM_DEFAULT,
          dialogTitle: "Player host",
          dialogMessage: "",
        },
      },
    ];
  }
}
