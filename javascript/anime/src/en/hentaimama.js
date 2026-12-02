const mangayomiSources = [
  {
    "name": "HentaiMama",
    "id": 1846239075,
    "lang": "en",
    "baseUrl": "https://hentaimama.io",
    "iconUrl": "https://hentaimama.io/wp-content/themes/dooplay/assets/img/favicon.png?v=3",
    "typeSource": "single",
    "itemType": 1,
    "version": "0.1.0",
    "pkgPath": "anime/src/en/hentaimama.js",
    "isManga": false,
    "isNsfw": true,
    "hasCloudflare": false,
    "isFullData": false,
    "appMinVerReq": "0.5.0",
    "sourceCodeUrl": "https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/refs/heads/main/javascript/anime/src/en/hentaimama.js",
    "dateFormat": "",
    "dateFormatLocale": "",
    "additionalParams": "",
    "sourceCodeLanguage": 1,
    "notes": "",
  },
];

// [display name, url slug] for every genre the site lists on /genres-filter/.
const GENRES = [["Uncensored", "uncensored"], ["3D", "3d"], ["Action", "action"], ["Adventure", "adventure"], ["Ahegao", "ahegao"], ["Anal", "anal"], ["Animal Girls", "animal-ears"], ["Armpit fetish", "armpit-fetish"], ["BDSM", "bdsm"], ["Blackmail", "blackmail"], ["Blonde", "blonde"], ["Blowjob", "blowjob"], ["Bondage", "bondage"], ["Brainwashed", "brainwashed"], ["Bunny Girl", "bunny-girl"], ["Cat Girl", "cat-girl"], ["Comedy", "comedy"], ["Condom", "condom"], ["Cosplay", "cosplay"], ["Creampie", "creampie"], ["Cross-dressing", "cross-dressing"], ["Cunnilingus", "cunnilingus"], ["Cute & Funny", "cutefunny"], ["Dark Skin", "dark-skin"], ["DeepThroat", "deepthroat"], ["Demi-Human", "demi-human"], ["Demons", "demons"], ["Doctor", "doctor"], ["Domination", "domination"], ["Double Penetration", "double-penatration"], ["Drama", "drama"], ["Dubbed", "dubbed"], ["Ecchi", "ecchi"], ["Elf", "elf"], ["Facesitting", "facesitting"], ["Facial", "facial"], ["Family", "family"], ["Fantasy", "fantasy"], ["Female Doctor", "female-doctor"], ["Female Teacher", "female-teacher"], ["Femdom", "femdom"], ["Filmed", "filmed"], ["Fisting", "fisting"], ["Footjob", "footjob"], ["Furry", "furry"], ["Futanari", "futanari"], ["Gangbang", "gangbang"], ["Gender Bender", "gender-bender"], ["Gyaru", "gyaru"], ["Hand Job", "hand-job"], ["Harem", "harem"], ["Historical", "historical"], ["Horny Slut", "horny-slut"], ["Horror", "horror"], ["Housewife", "housewife"], ["Humiliation", "humiliation"], ["Incest", "incest"], ["Inflation", "inflation"], ["Internal Cumshot", "internal-cumshot"], ["Kiss", "kiss"], ["Lactation", "lactation"], ["Large Breasts", "large-breasts"], ["Magical Girls", "magical-girls"], ["Maid", "maid"], ["Martial Arts", "martial-arts"], ["Masturbation", "masturbation"], ["Megane", "megane"], ["MILF", "milf"], ["Mind Break", "mind-break"], ["Molestation", "molestation"], ["Monsters", "monsters"], ["Nekomimi", "nekomimi"], ["Nipple Fuck", "nipple-fuck"], ["Non-Japanese", "non-japanese"], ["NTR", "ntr"], ["Nuns", "nuns"], ["Nurses", "nurses"], ["Office Ladies", "office-ladies"], ["Orc/Goblin", "orc"], ["Orgy", "orgy"], ["Piercing", "piercing"], ["Police", "police"], ["POV", "pov"], ["Pregnant", "pregnant"], ["Princess", "princess"], ["Public Sex", "public-sex"], ["Rape", "rape"], ["Rim job", "rim-job"], ["Romance", "romance"], ["Scat", "scat"], ["School Girls", "school-girls"], ["Sci-Fi", "sci-fi"], ["Sci-Fi & Fantasy", "sci-fi-fantasy"], ["Shimapan", "shimapan"], ["Short", "short"], ["Shoutacon", "shoutacon"], ["Sleeping", "sleeping"], ["Small Breasts", "small-breasts"], ["Sports", "sports"], ["Squirting", "squirting"], ["Stand Sex", "stand-sex"], ["Step Daughter", "step-daughter"], ["Step Mother", "step-mother"], ["Step Sister", "step-sister"], ["Stocking", "stocking"], ["Strap-on", "strap-on"], ["Succubus", "succubus"], ["Super Power", "super-power"], ["Supernatural", "supernatural"], ["Swimsuit", "swimsuit"], ["Tentacles", "tentacles"], ["Three some", "three-some"], ["Tits Fuck", "tits-fuck"], ["Toys", "toys"], ["Train Molestation", "train-molestation"], ["Trap", "trap"], ["Tsundere", "tsundere"], ["Ugly Bastard", "ugly-bastard"], ["Urination", "urination"], ["Vampire", "vampire"], ["Vanilla", "vanilla"], ["Virgins", "virgins"], ["Watersports", "watersports"], ["Widow", "widow"], ["Womb Tattoo", "womb-tattoo"], ["X-Ray", "x-ray"], ["Yandere/Psychopath", "yandere-psychopath"], ["Yuri", "yuri"]];

// The three "mirrors" the episode page offers, keyed by the option number the
// site's own get_player_contents call uses. Each one opens an embed page that
// carries the real stream URL in its JW Player setup.
const MIRRORS = [
  { opt: 5, key: "mp4", label: "MP4" },
  { opt: 3, key: "hls", label: "HLS" },
  { opt: 1, key: "alt", label: "MP4 (alt)" },
];

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
  }

  get ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36";
  }

  get headers() {
    return {
      "User-Agent": this.ua,
      "Referer": this.source.baseUrl + "/",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    };
  }

  // The app calls getHeaders(url) as a method for every cover image, so this
  // must stay a method, not a getter.
  getHeaders(url) {
    return { "User-Agent": this.ua, "Referer": this.source.baseUrl + "/" };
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

  async fetchHtml(url) {
    var res = await this.client.get(url, this.headers);
    return res.body || "";
  }

  _decodeHtml(s) {
    return (s || "")
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&#0*34;|&quot;/g, '"')
      .replace(/&#0*8211;|&ndash;/g, "\u2013")
      .replace(/&#0*38;|&amp;/g, "&")
      .replace(/&#0*60;|&lt;/g, "<")
      .replace(/&#0*62;|&gt;/g, ">")
      .replace(/&nbsp;/g, " ")
      .replace(/&#(\d+);/g, function (_m, n) { return String.fromCharCode(parseInt(n, 10)); })
      .replace(/&#x([0-9a-fA-F]+);/g, function (_m, n) { return String.fromCharCode(parseInt(n, 16)); });
  }

  _strip(s) {
    return this._decodeHtml((s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
  }

  // ── Lists ───────────────────────────────────────────────────────────────────
  // Series, genre and search pages all use <article class="series-card">.

  parseList(html) {
    var list = [];
    var seen = {};
    var parts = html.split('<article class="series-card"');
    for (var i = 1; i < parts.length; i++) {
      var card = parts[i];
      var end = card.indexOf("</article>");
      if (end !== -1) card = card.slice(0, end);
      var link = card.match(/class="sc-title"><a href="([^"]+)"[^>]*>([^<]*)<\/a>/);
      if (!link || seen[link[1]]) continue;
      seen[link[1]] = true;
      var img = card.match(/<img[^>]+src="([^"]+)"/);
      list.push({
        name: this._decodeHtml(link[2].trim()),
        link: link[1],
        imageUrl: img ? img[1] : "",
      });
    }
    var pg = html.match(/data-pages="(\d+)" data-page="(\d+)"/);
    var hasNextPage = pg ? parseInt(pg[2], 10) < parseInt(pg[1], 10) : false;
    return { list: list, hasNextPage: hasNextPage };
  }

  async browse(page, genre, sort, query) {
    var base = this.source.baseUrl;
    var url;
    if (query) {
      url = base + (page > 1 ? "/page/" + page + "/" : "/") + "?s=" + encodeURIComponent(query);
    } else {
      var path = genre ? "/genre/" + genre + "/" : "/hentai-series/";
      url = base + path + (page > 1 ? "page/" + page + "/" : "");
      if (sort) url += "?filter=" + sort;
    }
    return this.parseList(await this.fetchHtml(url));
  }

  async getPopular(page) {
    return await this.browse(page, "", "alltime", "");
  }

  async getLatestUpdates(page) {
    return await this.browse(page, "", "recent", "");
  }

  // Filter positions follow getFilterList(): 0 Sort, 1 Genre.
  async search(query, page, filters) {
    var f = filters || [];
    var pick = function (i) {
      var x = f[i];
      if (!x || !x.values || typeof x.state !== "number") return "";
      var o = x.values[x.state];
      return o ? o.value : "";
    };
    return await this.browse(page, pick(1), pick(0), (query || "").trim());
  }

  // ── Detail ──────────────────────────────────────────────────────────────────

  async getDetail(url) {
    var html = await this.fetchHtml(url);

    var t = html.match(/<h1 class="dsc-title">([^<]*)<\/h1>/);
    var name = t ? this._decodeHtml(t[1].trim()) : "";

    var imageUrl = "";
    var p = html.match(/class="dsc-poster"><img[^>]+src="([^"]+)"/);
    if (p) imageUrl = p[1];
    if (!imageUrl) {
      var og = html.match(/<meta property="og:image" content="([^"]+)"/);
      if (og) imageUrl = og[1];
    }

    var description = "";
    var d = html.match(/<div class="dsc-desc">([\s\S]*?)<\/div>/);
    if (d) description = this._strip(d[1]);

    var genre = [];
    var g = html.match(/<div class="dsc-genres">([\s\S]*?)<\/div>/);
    if (g) {
      var gr = /<a [^>]*>([^<]+)<\/a>/g;
      var gm;
      while ((gm = gr.exec(g[1])) !== null) genre.push(this._decodeHtml(gm[1].trim()));
    }

    // 0 ongoing, 1 completed
    var status = 5;
    if (/dsc-chip is-completed/.test(html)) status = 1;
    else if (/dsc-chip is-airing/.test(html)) status = 0;

    var studio = html.match(/<span>Studio<\/span><b>([\s\S]*?)<\/b>/);
    var author = studio ? this._strip(studio[1]) : "";

    // Episodes are listed oldest first; the app wants newest first.
    var chapters = [];
    var rx = /<a class="dt-se-item" href="([^"]+)">([\s\S]*?)<\/a>(?=<a class="dt-se-item"|<\/div>)/g;
    var m;
    while ((m = rx.exec(html)) !== null) {
      var body = m[2];
      var num = body.match(/<b class="dt-se-num">\s*EP\s*([\d.]+)/);
      var title = body.match(/<b class="dt-se-title">([^<]*)<\/b>/);
      var date = body.match(/<span class="dt-se-date">([^<]*)<\/span>/);
      var label = title ? this._decodeHtml(title[1].trim()) : "";
      if (!label) label = "Episode " + (num ? num[1] : String(chapters.length + 1));
      var ts = date ? Date.parse(this._decodeHtml(date[1].trim())) : NaN;
      chapters.push({
        name: label,
        url: m[1],
        dateUpload: isNaN(ts) ? "" : String(ts),
      });
    }
    chapters.reverse();

    return {
      name: name,
      imageUrl: imageUrl,
      description: description,
      author: author,
      genre: genre,
      status: status,
      link: url,
      chapters: chapters,
    };
  }

  // ── Streams ─────────────────────────────────────────────────────────────────

  _unescapeJs(s) {
    return (s || "").replace(/\\\//g, "/").replace(/\\u0026/g, "&");
  }

  // Ask the site for one mirror's iframe, open it, and read the JW Player
  // sources out of it. Returns [{url, label, type}].
  async resolveMirror(postId, mirror, epUrl) {
    var out = [];
    try {
      var res = await this.client.post(
        this.source.baseUrl + "/wp-admin/admin-ajax.php",
        {
          "User-Agent": this.ua,
          "Referer": epUrl,
          "Origin": this.source.baseUrl,
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
        },
        { action: "get_player_contents", a: postId, i: String(mirror.opt) }
      );
      var arr = JSON.parse(res.body || "[]");
      var frame = arr[mirror.opt - 1] || "";
      var src = frame.match(/src="([^"]+)"/);
      if (!src) return out;
      var embedUrl = this._decodeHtml(src[1]);
      var emb = await this.client.get(embedUrl, {
        "User-Agent": this.ua,
        "Referer": epUrl,
      });
      var body = emb.body || "";
      var sm = body.match(/sources:\s*(\[[\s\S]*?\])\s*,\s*(?:tracks|advertising|image)/);
      if (!sm) return out;
      var sources = JSON.parse(sm[1]);
      for (var i = 0; i < sources.length; i++) {
        var s = sources[i];
        if (!s || !s.file) continue;
        out.push({ url: this._unescapeJs(s.file), label: s.label || "", type: s.type || "" });
      }
    } catch (e) {}
    return out;
  }

  qualityRank(label) {
    var n = parseInt(String(label).replace(/\D/g, ""), 10);
    return isNaN(n) ? 0 : n;
  }

  async getVideoList(url) {
    var epUrl = url.indexOf("http") === 0 ? url : this.source.baseUrl + url;
    var html = await this.fetchHtml(epUrl);

    // The player's own ajax call carries the post id as "a: '<id>'".
    var idm = html.match(/get_player_contents[\s\S]{0,80}?a:\s*'(\d+)'/) || html.match(/data-post="(\d+)"/);
    if (!idm) return [];
    var postId = idm[1];

    var wanted = this.pref("hentaimama_servers", ["mp4", "hls", "alt"]);
    if (!Array.isArray(wanted) || wanted.length === 0) wanted = ["mp4", "hls", "alt"];

    var streams = [];
    var preferred = parseInt(this.pref("hentaimama_pref_quality", "1080"), 10) || 1080;
    var seen = {};
    for (var mi = 0; mi < MIRRORS.length; mi++) {
      var mirror = MIRRORS[mi];
      if (wanted.indexOf(mirror.key) === -1) continue;
      // Skip mirrors this episode doesn't have a tab for.
      if (html.indexOf('href="#option-' + mirror.opt + '"') === -1) continue;
      var found = await this.resolveMirror(postId, mirror, epUrl);
      var items = [];
      for (var i = 0; i < found.length; i++) {
        var f = found[i];
        if (seen[f.url]) continue;
        seen[f.url] = true;
        var isHls = f.type === "hls" || /\.m3u8(\?|$)/.test(f.url);
        var q = f.label ? f.label : (isHls ? "Auto" : "Default");
        items.push({
          url: f.url,
          quality: mirror.label + " " + q,
          rank: isHls ? 1 : this.qualityRank(f.label),
        });
      }
      // Within a mirror: preferred quality first, then descending.
      items.sort(function (a, b) {
        var da = a.rank === preferred ? -1 : 0;
        var db = b.rank === preferred ? -1 : 0;
        if (da !== db) return da - db;
        return b.rank - a.rank;
      });
      for (var k = 0; k < items.length; k++) {
        streams.push({
          url: items[k].url,
          originalUrl: items[k].url,
          quality: items[k].quality,
          headers: { "User-Agent": this.ua },
          subtitles: [],
        });
      }
    }
    return streams;
  }

  // ── Filters & settings ──────────────────────────────────────────────────────

  getFilterList() {
    var opt = function (name, value) { return { type_name: "SelectOption", name: name, value: value }; };
    var genres = [opt("All", "")];
    for (var i = 0; i < GENRES.length; i++) genres.push(opt(GENRES[i][0], GENRES[i][1]));
    return [
      {
        type_name: "SelectFilter", name: "Sort", state: 0,
        values: [opt("Most viewed (all time)", "alltime"), opt("Recently updated", "recent"),
                 opt("Rating", "rating"), opt("Views this week", "weekly"),
                 opt("Views this month", "monthly"), opt("A-Z", "alphabet")],
      },
      { type_name: "SelectFilter", name: "Genre", state: 0, values: genres },
    ];
  }

  getSourcePreferences() {
    return [
      {
        key: "hentaimama_pref_quality",
        listPreference: {
          title: "Preferred quality",
          summary: "Listed first within each server",
          valueIndex: 0,
          entries: ["1080p", "720p", "480p"],
          entryValues: ["1080", "720", "480"],
        },
      },
      {
        key: "hentaimama_servers",
        multiSelectListPreference: {
          title: "Servers",
          summary: "MP4 plays fastest; HLS is adaptive; MP4 (alt) is a single lower-quality file",
          entries: ["MP4 (mi-1)", "HLS (mi-2)", "MP4 alt (mi-3)"],
          entryValues: ["mp4", "hls", "alt"],
          values: ["mp4", "hls", "alt"],
        },
      },
    ];
  }
}
