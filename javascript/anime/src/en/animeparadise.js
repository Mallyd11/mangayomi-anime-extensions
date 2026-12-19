//update
const mangayomiSources = [
  {
    "name": "AnimeParadise",
    "id": 419768715,
    "lang": "en",
    "baseUrl": "https://animeparadise.moe",
    "apiUrl": "https://api.animeparadise.moe",
    "iconUrl":
      "https://www.google.com/s2/favicons?sz=128&domain=https://animeparadise.moe",
    "typeSource": "single",
    "itemType": 1,
    "version": "0.4.0",
    "pkgPath": "anime/src/en/animeparadise.js",
    "notes": "",
  },
];

// The site's stream host fails about half its requests at random (its own
// upstream 429s); this Worker (proxy/animeparadise-worker.js) retries them.
var DEFAULT_STREAM_HOST = "https://animeparadise-retry.mallybus7.workers.dev";

class DefaultExtension extends MProvider {
  getPreference(key) {
    const preferences = new SharedPreferences();
    return preferences.get(key);
  }

  async extractFromUrl(url) {
    var res = await new Client().get(this.source.baseUrl + url);
    var doc = new Document(res.body);
    var jsonData = doc.selectFirst("#__NEXT_DATA__").text;
    return JSON.parse(jsonData).props.pageProps;
  }

  async requestAPI(slug) {
    var api = `${this.source.apiUrl}/${slug}`;
    var response = await new Client().get(api);
    var body = JSON.parse(response.body);
    return body;
  }

  async formList(slug, page = 1) {
    var isEpisodeList = slug.includes("recently-added");
    var limit = isEpisodeList ? 10 : 30;
    var separator = slug.includes("?") ? "&" : "?";
    var pagedSlug = slug + `${separator}page=${page}&limit=${limit}`;
    var jsonData = await this.requestAPI(pagedSlug);
    var list = [];
    if (isEpisodeList) {
      jsonData.data.forEach((item) => {
        list.push({
          "name": item.origin.title,
          "link": item.origin.link,
          "imageUrl": item.image,
        });
      });
    } else {
      jsonData.data.forEach((item) => {
        list.push({
          "name": item.title,
          "link": item.link,
          "imageUrl": item.posterImage.original,
        });
      });
    }

    return {
      "list": list,
      "hasNextPage": list.length >= limit,
    };
  }

  async getPopular(page) {
    return await this.formList("search?q=", page);
  }

  async getLatestUpdates(page) {
    var pref = this.getPreference("animeparadise_pref_latest_tab");
    if (pref === "recent_ep") {
      return await this.formList("ep/recently-added", page);
    }
    return await this.formList(`search?q=&sort=${encodeURIComponent('{"postDate":-1}')}`, page);
  }
  async search(query, page, filters) {
    try {
      var season = (filters && filters[0] && filters[0].values) ? filters[0].values[filters[0].state].value : "";
      var year = (filters && filters[1] && filters[1].values) ? filters[1].values[filters[1].state].value : "";

      var genre = "genre[]=";
      if (filters && filters[2] && filters[2].state) {
        for (var filter of filters[2].state) {
          if (filter.state == true) genre += `${filter.value}&genre[]=`;
        }
      }
      var slug = `search?q=${query}&year=${year}&season=${season}&${genre}`;
      return await this.formList(slug);
    } catch (e) {
      return { list: [], hasNextPage: false };
    }
  }
  statusCode(status) {
    return (
      {
        "current": 0,
        "finished": 1,
      }[status] ?? 5
    );
  }

  async getDetail(url) {
    var linkSlug = this.source.baseUrl + `/anime/`;
    if (url.includes(linkSlug)) url = url.replace(linkSlug, "");

    var res = await this.requestAPI(`anime/${url}`);
    var jsonData = res.data;
    var details = {};
    var chapters = [];
    details.imageUrl = jsonData.posterImage.original;
    details.description = jsonData.synopsys;
    details.genre = jsonData.genres;
    details.status = this.statusCode(jsonData.status);
    var id = jsonData._id;
    var epAPI = await this.requestAPI(`anime/${id}/episode`);
    epAPI.data.forEach((ep) => {
      var epName = `E${ep.number}: ${ep.title}`;
      var epUrl = `${ep.uid}?origin=${ep.origin}`;
      chapters.push({ name: epName, url: epUrl });
    });
    details.link = `${linkSlug}${url}`;
    details.chapters = chapters.reverse();
    return details;
  }
  // Sorts streams based on user preference.
  async sortStreams(streams) {
    var sortedStreams = [];
    var copyStreams = streams.slice();

    var pref = await this.getPreference("animeparadise_pref_video_resolution");
    for (var stream of streams) {
      if (stream.quality.indexOf(pref) > -1) {
        sortedStreams.push(stream);
        var index = copyStreams.indexOf(stream);
        if (index > -1) {
          copyStreams.splice(index, 1);
        }
        break;
      }
    }
    return [...sortedStreams, ...copyStreams];
  }

  // Extracts the streams url for different resolutions from a hls stream.
  async extractStreams(url, autoOnly = false) {
    var host = this.getPreference("animeparadise_stream_host");
    if (host === null || host === undefined) host = DEFAULT_STREAM_HOST;
    host = String(host).trim().replace(/\/+$/, "");
    var proxyBase = (host || "https://stream.animeparadise.moe") + "/";
    var streamHeaders = {
      "Referer": "https://animeparadise.moe/",
      "Origin": "https://animeparadise.moe",
    };
    var proxiedUrl = proxyBase + "m3u8?url=" + url;
    var streams = [
      {
        url: proxiedUrl,
        originalUrl: proxiedUrl,
        quality: "Auto",
        headers: streamHeaders,
      },
    ];

    if (!autoOnly) {
      const response = await new Client().get(proxiedUrl, streamHeaders);
      if (response.statusCode == 200) {
        const body = response.body;
        const lines = body.split("\n");
        // Origin without trailing slash — variant URIs below are root-relative.
        var proxyOrigin = proxyBase.replace(/\/+$/, "");
        // Base for resolving upstream-relative URIs, used only when the master
        // hands back an absolute upstream URL rather than a proxy path.
        var baseUrl = url.substring(0, url.lastIndexOf("/") + 1);

        // The audio is a separate rendition (EXT-X-MEDIA), so a bare variant
        // URL plays silent video. Collect the renditions (default language
        // first) and attach them to every quality as external `audios`.
        var audios = [];
        for (let i = 0; i < lines.length; i++) {
          if (!lines[i].startsWith("#EXT-X-MEDIA:") || lines[i].indexOf("TYPE=AUDIO") < 0) continue;
          var uriM = lines[i].match(/URI="([^"]+)"/);
          if (!uriM) continue;
          var nameM = lines[i].match(/NAME="([^"]*)"/);
          var aUrl = uriM[1].startsWith("http")
            ? uriM[1]
            : uriM[1].charAt(0) === "/"
              ? proxyOrigin + uriM[1]
              : proxyBase + "m3u8?url=" + baseUrl + uriM[1];
          var entry = { file: aUrl, label: nameM ? nameM[1] : "Audio" };
          if (lines[i].indexOf("DEFAULT=YES") > -1) audios.unshift(entry);
          else audios.push(entry);
        }

        for (let i = 0; i < lines.length; i++) {
          if (lines[i].startsWith("#EXT-X-STREAM-INF:")) {
            var resMatch = lines[i].match(/RESOLUTION=(\d+x\d+)/);
            // I-frame and audio-only renditions carry no RESOLUTION; skipping
            // them avoids a null deref that killed the whole variant loop.
            if (!resMatch) continue;
            var resolution = resMatch[1];
            var nextLine = (lines[i + 1] || "").trim();
            if (!nextLine || nextLine.startsWith("#")) continue;

            // The proxy rewrites variant URIs to its own root-relative paths
            // ("/m3u8?url=<token>"), so they are already proxied. Wrapping them
            // in another "m3u8?url=" produced a nested URL that resolved to an
            // error page — every non-Auto quality was broken.
            var m3u8Url;
            if (nextLine.startsWith("http")) {
              m3u8Url = proxyBase + "m3u8?url=" + nextLine;
            } else if (nextLine.charAt(0) === "/") {
              m3u8Url = proxyOrigin + nextLine;
            } else {
              m3u8Url = proxyBase + "m3u8?url=" + baseUrl + nextLine;
            }

            streams.push({
              url: m3u8Url,
              originalUrl: m3u8Url,
              quality: resolution,
              headers: streamHeaders,
              audios: audios,
            });
          }
        }
      }
    }

    return streams;
  }

  // For anime episode video list
  async getVideoList(url) {
    var jsonData = await this.requestAPI(`ep/${url}`);
    var epData = jsonData.data.episode;

    var pref = this.getPreference("animeparadise_pref_video_resolution");
    var streams = await this.extractStreams(epData.streamLink, pref === "auto");

    var host = this.getPreference("animeparadise_stream_host");
    if (host === null || host === undefined) host = DEFAULT_STREAM_HOST;
    host = String(host).trim().replace(/\/+$/, "");
    var subtitles = epData.subData.map((sub) => ({
      "label": sub.label,
      "file": sub.src.startsWith("http")
        ? (host ? sub.src.replace("https://stream.animeparadise.moe", host) : sub.src)
        : `${this.source.apiUrl}/stream/file/${sub.src}`,
    }));

    streams[0].subtitles = subtitles;

    return streams;
  }

  addCatogory(arr, typ) {
    arr = arr.map((x) => ({ type_name: typ, name: x, value: x }));
    arr.unshift({
      type_name: typ,
      name: "All",
      value: "",
    });
    return arr;
  }

  getFilterList() {
    var seasons = ["Winter", "Spring", "Summer", "Fall"];

    const currentYear = new Date().getFullYear();
    var years = Array.from({ length: currentYear - 1939 }, (_, i) =>
      (i + 1940).toString()
    ).reverse();

    var genres = [
      "Action",
      "Adventure",
      "Comedy",
      "Drama",
      "Ecchi",
      "Fantasy",
      "Horror",
      "Mahou Shojo",
      "Mecha",
      "Music",
      "Mystery",
      "Psychological",
      "Romance",
      "Sci-Fi",
      "Slice of Life",
      "Sports",
      "Supernatural",
      "Thriller",
    ].map((x) => ({ type_name: "CheckBox", name: x, value: x }));

    return [
      {
        type_name: "SelectFilter",
        name: "Season",
        state: 0,
        values: this.addCatogory(seasons, "SelectOption"),
      },
      {
        type_name: "SelectFilter",
        name: "Year",
        state: 0,
        values: this.addCatogory(years, "SelectOption"),
      },
      {
        type_name: "GroupFilter",
        name: "Genres",
        state: genres,
      },
    ];
  }

  getSourcePreferences() {
    return [
      {
        key: "animeparadise_pref_latest_tab",
        listPreference: {
          title: "Latest tab category",
          summary: "Anime list to be shown in latest tab",
          valueIndex: 0,
          entries: ["Recently added anime", "Recently added episode"],
          entryValues: ["recent_ani", "recent_ep"],
        },
      },
      {
        key: "animeparadise_stream_host",
        editTextPreference: {
          title: "Stream retry helper",
          summary: "A Cloudflare Worker that retries the site's failing stream requests. Clear it to use the site directly.",
          value: DEFAULT_STREAM_HOST,
          dialogTitle: "Stream retry helper",
          dialogMessage: "stream.animeparadise.moe fails about half of its requests at random, which makes " +
            "episodes buffer forever. This helper retries them. Leave blank to connect to the site directly.",
        },
      },
      {
        key: "animeparadise_pref_video_resolution",
        listPreference: {
          title: "Preferred video resolution",
          summary: "",
          valueIndex: 0,
          entries: ["Auto", "1080p", "720p", "360p"],
          entryValues: ["auto", "1080", "720", "360"],
        },
      },
    ];
  }
}
