// AnimeParadise retry front for its stream host (Cloudflare Worker).
//
// stream.animeparadise.moe fails about half of its requests at random with
// "Proxy response (429) !== 200" (its own upstream rate-limiting it), and a
// retry usually succeeds. The player can't retry a segment, so this does.
//
// Locked to that one host and to its three paths (m3u8, ts, captions): it is
// not an open proxy. Playlist URIs from the host are root-relative, so they
// keep coming back through this Worker without any rewriting.
//
// Deploy: wrangler.jsonc { "name": "animeparadise-retry", "main": "animeparadise-worker.js",
//   "compatibility_date": "2025-01-01", "workers_dev": true }  then  npx wrangler deploy

const UPSTREAM = "https://stream.animeparadise.moe";
const ALLOWED = ["/m3u8", "/ts", "/captions"];
const TRIES = 6;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("animeparadise-retry ok");
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405 });
    if (!ALLOWED.includes(url.pathname) || !url.searchParams.get("url")) return new Response("not found", { status: 404 });

    const headers = {
      "Referer": "https://animeparadise.moe/",
      "Origin": "https://animeparadise.moe",
      "User-Agent": "Mozilla/5.0",
    };
    const range = request.headers.get("Range");
    if (range) headers["Range"] = range;

    let last = null;
    for (let i = 0; i < TRIES; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, 150 * i));
      try {
        const res = await fetch(UPSTREAM + url.pathname + url.search, { headers, method: request.method });
        if (res.status < 500) {
          const out = new Response(res.body, res);
          out.headers.set("Access-Control-Allow-Origin", "*");
          return out;
        }
        last = res;
        await res.arrayBuffer().catch(() => {}); // drain before retrying
      } catch (e) {
        last = null;
      }
    }
    return new Response("upstream kept failing", { status: 502 });
  },
};
