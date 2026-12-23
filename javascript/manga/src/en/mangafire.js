const mangayomiSources = [
  {
    "name": "MangaFire",
    "id": 2301122562,
    "lang": "en",
    "baseUrl": "https://mangafire.to",
    "apiUrl": "",
    "iconUrl":
      "https://www.google.com/s2/favicons?sz=64&domain=https://mangafire.to/",
    "typeSource": "single",
    "isManga": true,
    "itemType": 0,
    "hasCloudflare": false,
    "version": "0.4.0",
    "dateFormat": "",
    "dateFormatLocale": "",
    "pkgPath": "manga/src/en/mangafire.js",
  },
];

// Author: Mallyd11
//
// MangaFire's /api/v2 needs a signed `vrf` token and encrypts its responses, and
// the keys for both are replaced every few days. Nothing is re-implemented here:
// the site's own API client is loaded inside the app's webview (same origin) and
// asked for the data, so a key rotation needs no update. What can break it is a
// change to how the site's bundle sets that client up (see PAGE_SCRIPT).

const EXCLUDED_GENRES = [7, 268929, 268930, 268932]; // Ecchi, Adult, Hentai, Smut

// Runs inside the webview. __JOB__ is replaced with the request description.
const PAGE_SCRIPT = `
(async function () {
  var job = __JOB__;
  var done = function (value) {
    window.flutter_inappwebview.callHandler('setResponse', JSON.stringify(value));
  };
  try {
    var find = function (text, pattern, what) {
      var match = text.match(pattern);
      if (!match) throw new Error('site changed (' + what + ' not found)');
      return match;
    };
    var html = await (await fetch('/', { cache: 'no-store' })).text();
    var mainUrl = find(html, /https:[^"']+\\/main-[^"'\\/]+\\.js/, 'main script')[0];
    var main = await (await fetch(mainUrl)).text();
    var imports = find(main, /import\\{([^}]*)\\}from"\\.\\/(polyfill-[^"]+)"/, 'signer import');
    var names = {};
    imports[1].split(',').forEach(function (part) {
      var pair = part.split(' as ');
      names[pair[1] || pair[0]] = pair[0];
    });
    var axios = find(main, /[\\w$]+=([\\w$]+)\\.create\\(\\{baseURL:.\\/api\\/v2/, 'API client')[1];
    var sign = find(main, /\\.interceptors\\.request\\.use\\([\\w$]+=>([\\w$]+)\\(/, 'request signer')[1];
    var open = find(main, /\\.interceptors\\.response\\.use\\([\\w$]+=>\\([^)]*\\),([\\w$]+)\\(/, 'response decoder')[1];
    var lib = await import(mainUrl.replace(/main-[^\\/]+$/, imports[2]));
    var client = lib[names[axios]].create({ baseURL: '/api/v2', headers: { Accept: 'application/json' } });
    client.interceptors.request.use(function (config) {
      return lib[names[sign]](config, function (c) { return client.getUri(c); });
    });
    client.interceptors.response.use(function (response) { return lib[names[open]](response); });
    var get = async function (path, params) {
      return (await client.get(path, { params: params })).data;
    };

    if (job.kind === 'title') {
      var detail = (await get('/titles/' + job.id)).data;
      if (job.volumes) {
        var volumes = [];
        for (var vp = 1; vp <= 20; vp++) {
          var list = await get('/titles/' + job.id + '/volumes',
            { language: 'en', order: 'desc', page: vp, limit: 200 });
          list.data.forEach(function (v) {
            volumes.push({ id: v.id, number: v.number, name: v.name, count: v.chapter_count });
          });
          if (!list.meta || !list.meta.has_more) break;
        }
        if (volumes.length) {
          done({ data: { detail: detail, volumes: volumes } });
          return;
        }
      }
      var chapters = [];
      for (var page = 1; page <= 60; page++) {
        var res = await get('/titles/' + job.id + '/chapters',
          { language: 'en', order: 'desc', page: page, limit: 200 });
        res.data.forEach(function (c) {
          chapters.push({ id: c.id, number: c.number, name: c.name, type: c.type, at: c.created_at });
        });
        if (!res.meta || !res.meta.has_more) break;
      }
      done({ data: { detail: detail, chapters: chapters } });
    } else {
      done({ data: await get(job.path, job.params) });
    }
  } catch (e) {
    var body = e && e.response && e.response.data;
    done({ error: (body && body.message) || String((e && e.message) || e) });
  }
})();
`;

class DefaultExtension extends MProvider {
  getHeaders(url) {
    return { Referer: `${this.source.baseUrl}/` };
  }

  getBooleanPreference(key) {
    try {
      return !!new SharedPreferences().get(key);
    } catch (e) {
      return false;
    }
  }

  async runInSite(job) {
    const script = PAGE_SCRIPT.replace("__JOB__", () => JSON.stringify(job));
    // A tiny same-origin page: the site's app never has to boot or render.
    const raw = await evaluateJavascriptViaWebview(
      `${this.source.baseUrl}/manifest.webmanifest`,
      {},
      [script],
      45
    );
    if (!raw) {
      throw new Error("MangaFire did not answer in the webview. Try again.");
    }
    const result = JSON.parse(raw);
    if (result.error) throw new Error(`MangaFire: ${result.error}`);
    return result.data;
  }

  async fetchTitles(params) {
    const res = await this.runInSite({
      kind: "get",
      path: "/titles",
      params,
    });
    const list = res.data.map((item) => ({
      name: item.title,
      imageUrl:
        (item.poster && (item.poster.medium || item.poster.large)) || "",
      link: item.url,
    }));
    return { list, hasNextPage: !!(res.meta && res.meta.has_more) };
  }

  baseParams(page) {
    const mature = this.getBooleanPreference("mangafire_pref_mature");
    const params = {
      content_ratings: ["safe", "suggestive"],
      page,
      limit: 30,
    };
    if (mature) params.content_ratings.push("erotica", "pornographic");
    return { params, mature };
  }

  async listBy(sort, page) {
    const { params, mature } = this.baseParams(page);
    params.order = { [sort]: "desc" };
    if (!mature) params.genres_ex = EXCLUDED_GENRES;
    return await this.fetchTitles(params);
  }

  async getPopular(page) {
    return await this.listBy("follows_total", page);
  }

  get supportsLatest() {
    return true;
  }

  async getLatestUpdates(page) {
    return await this.listBy("chapter_updated_at", page);
  }

  async search(query, page, filters) {
    const { params, mature } = this.baseParams(page);
    const checked = (index) =>
      ((filters && filters[index] && filters[index].state) || [])
        .filter((option) => option.state)
        .map((option) => option.value);

    const sortFilter = filters && filters[0];
    let sort =
      (sortFilter && sortFilter.values[sortFilter.state]?.value) ||
      "relevance:desc";
    // "Best match" means nothing without a search term.
    if (!query && sort === "relevance:desc") sort = "chapter_updated_at:desc";
    const [field, direction] = sort.split(":");
    params.order = { [field]: direction };

    const types = checked(1);
    if (types.length) params.types = types;
    const statuses = checked(2);
    if (statuses.length) params.statuses = statuses;
    const demographics = checked(3);
    if (demographics.length) params.demographics = demographics;
    const genres = [...checked(4), ...checked(5), ...checked(6)];
    if (genres.length) params.genres_in = genres;

    if (query) params.keyword = query;
    else if (!mature && !genres.length) params.genres_ex = EXCLUDED_GENRES;

    return await this.fetchTitles(params);
  }

  statusCode(status) {
    return (
      {
        releasing: 0,
        finished: 1,
        on_hiatus: 2,
        discontinued: 3,
        not_yet_released: 4,
      }[status] ?? 5
    );
  }

  stripHtml(html) {
    if (!html) return "";
    return html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&nbsp;/g, " ")
      .trim();
  }

  async getDetail(url) {
    const path = url.replace(this.source.baseUrl, "");
    const slug = path.split("/title/")[1] || path.split("/").pop();
    const hid = slug.split("-")[0];
    let readByVolume = false;
    try {
      readByVolume =
        new SharedPreferences().get("mangafire_pref_reading_type") ===
        "volumes";
    } catch (e) {}
    // Titles with no English volumes come back with their chapters instead.
    const {
      detail,
      volumes,
      chapters: all = [],
    } = await this.runInSite({ kind: "title", id: hid, volumes: readByVolume });

    let items = all;
    if (!this.getBooleanPreference("mangafire_pref_show_unofficial")) {
      // Hide unofficial copies of a chapter that also has an official release.
      const official = new Set(
        all.filter((c) => c.type === "official").map((c) => c.number)
      );
      items = all.filter(
        (c) => c.type === "official" || !official.has(c.number)
      );
    }

    const chapters = items.map((c) => {
      let name = `Chapter ${c.number}`;
      // Some names already begin with the chapter number.
      if (c.name) {
        name = c.name.startsWith(name) ? c.name : `${name}: ${c.name}`;
      }
      if (c.type && c.type !== "official") name += " [Unofficial]";
      return {
        name,
        url: `${detail.url}/chapter/${c.id}`,
        dateUpload: String(c.at * 1000),
      };
    });

    for (const v of volumes || []) {
      let name = `Volume ${v.number}`;
      if (v.name) name = `${name}: ${v.name}`;
      chapters.push({
        name,
        url: `${detail.url}/volume/${v.id}`,
        scanlator: v.count ? `${v.count} chapters` : "",
      });
    }

    const titles = (list) => (list || []).map((x) => x.title || x.name);
    return {
      name: detail.title,
      link: detail.url,
      imageUrl:
        (detail.poster && (detail.poster.large || detail.poster.medium)) || "",
      description: this.stripHtml(detail.synopsisHtml || detail.synopsis_html),
      genre: titles(detail.genres),
      status: this.statusCode(detail.status),
      author: titles(detail.authors).join(", "),
      artist: titles(detail.artists).join(", "),
      chapters,
    };
  }

  async getPageList(url) {
    const id = url.split("/").pop();
    const kind = url.includes("/volume/") ? "volumes" : "chapters";
    const res = await this.runInSite({
      kind: "get",
      path: `/${kind}/${id}`,
      params: {},
    });
    const pages = res.data.pages.items || res.data.pages;
    return pages.map((p) => ({
      url: p.url,
      headers: { Referer: `${this.source.baseUrl}/` },
    }));
  }

  getFilterList() {
    const select = (name, options) => ({
      type_name: "SelectFilter",
      name,
      state: 0,
      values: options.map((x) => ({
        type_name: "SelectOption",
        name: x[0],
        value: x[1],
      })),
    });
    const group = (name, options) => ({
      type_name: "GroupFilter",
      name,
      state: options.map((x) => ({
        type_name: "CheckBox",
        name: x[0],
        value: String(x[1]),
      })),
    });
    return [
      select("Sort", [
        ["Best match", "relevance:desc"],
        ["Recently updated", "chapter_updated_at:desc"],
        ["Recently added", "created_at:desc"],
        ["Title (A-Z)", "title:asc"],
        ["Year (newest)", "year:desc"],
        ["Highest rated", "score:desc"],
        ["Rank", "rank:asc"],
        ["Trending", "trending:desc"],
        ["Most viewed - 7 days", "views_7d:desc"],
        ["Most viewed - 30 days", "views_30d:desc"],
        ["Most viewed - all time", "views_total:desc"],
        ["Most followed", "follows_total:desc"],
      ]),
      group("Type", [
        ["Manga", "manga"],
        ["Manhwa", "manhwa"],
        ["Manhua", "manhua"],
        ["Other", "other"],
      ]),
      group("Status", [
        ["Releasing", "releasing"],
        ["Finished", "finished"],
        ["On Hiatus", "on_hiatus"],
        ["Discontinued", "discontinued"],
        ["Not Yet Released", "not_yet_released"],
      ]),
      group("Demographic", [
        ["Shounen", 268918],
        ["Shoujo", 268917],
        ["Seinen", 268920],
        ["Josei", 268919],
        ["Kodomo", 340652],
      ]),
      group("Genre", [
        ["Action", 1],
        ["Adult", 268929],
        ["Adventure", 78],
        ["Boys Love", 4],
        ["Comedy", 5],
        ["Crime", 268921],
        ["Drama", 6],
        ["Ecchi", 7],
        ["Fantasy", 79],
        ["Girls Love", 9],
        ["Hentai", 268930],
        ["Historical", 268922],
        ["Horror", 530],
        ["Isekai", 13],
        ["Magical Girls", 268923],
        ["Mature", 268931],
        ["Mecha", 19],
        ["Medical", 268924],
        ["Mystery", 22],
        ["Philosophical", 268925],
        ["Psychological", 536],
        ["Romance", 26],
        ["Sci-Fi", 28],
        ["Slice of Life", 538],
        ["Smut", 268932],
        ["Sports", 34],
        ["Superhero", 268926],
        ["Thriller", 38],
        ["Tragedy", 268927],
        ["Wuxia", 268928],
      ]),
      group("Theme", [
        ["Aliens", 268933],
        ["Animals", 268934],
        ["Cooking", 268935],
        ["Crossdressing", 268936],
        ["Delinquents", 268937],
        ["Demons", 268938],
        ["Genderswap", 268939],
        ["Ghosts", 268940],
        ["Gyaru", 268941],
        ["Harem", 268942],
        ["Incest", 268943],
        ["Loli", 268944],
        ["Mafia", 268945],
        ["Magic", 268946],
        ["Martial Arts", 268947],
        ["Military", 268948],
        ["Monster Girls", 268949],
        ["Monsters", 268950],
        ["Music", 268951],
        ["Ninja", 268952],
        ["Office Workers", 268953],
        ["Police", 268954],
        ["Post-Apocalyptic", 268955],
        ["Reincarnation", 268956],
        ["Reverse Harem", 268957],
        ["Samurai", 268958],
        ["School Life", 268959],
        ["Shota", 268960],
        ["Supernatural", 268961],
        ["Survival", 268962],
        ["Time Travel", 268963],
        ["Traditional Games", 268964],
        ["Vampires", 268965],
        ["Video Games", 268966],
        ["Villainess", 268967],
        ["Virtual Reality", 268968],
        ["Zombies", 268969],
      ]),
      group("Format", [
        ["4-Koma", 268970],
        ["Adaptation", 268973],
        ["Anthology", 268971],
        ["Award Winning", 268972],
        ["Doujinshi", 268974],
        ["Full Color", 268978],
        ["Long Strip", 268976],
        ["Oneshot", 268975],
        ["Web Comic", 268977],
      ]),
    ];
  }

  getSourcePreferences() {
    return [
      {
        key: "mangafire_pref_reading_type",
        listPreference: {
          title: "Read by",
          summary: "Refresh a title after changing this",
          valueIndex: 0,
          entries: ["Chapters", "Volumes"],
          entryValues: ["chapters", "volumes"],
        },
      },
      {
        key: "mangafire_pref_mature",
        switchPreferenceCompat: {
          title: "Show mature content",
          summary: "Include erotica, pornographic, ecchi and smut titles",
          value: false,
        },
      },
      {
        key: "mangafire_pref_show_unofficial",
        switchPreferenceCompat: {
          title: "Show unofficial chapters",
          summary: "Also list unofficial copies of officially released chapters",
          value: false,
        },
      },
    ];
  }
}
