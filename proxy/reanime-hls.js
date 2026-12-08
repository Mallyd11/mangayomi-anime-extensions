// ReAnime playlist host.
//
// reanime's CDN (fernbucket.cc / lostdreamland.cc) serves ordinary HLS segments, AES-128
// encrypted with a plain key, but its playlists are obfuscated: the website decrypts them in
// the page and plays them from a blob. The extension decrypts them too, but a player can only
// be handed a playlist as an http(s) URL, and an extension has no server of its own. This is
// that server: the extension sends a compact description of the decrypted playlists in the
// query string and this turns it back into plain HLS. Nothing is fetched here and nothing is
// stored; the player then pulls the key and the segments straight from the CDN, which is why
// playback starts in about a second instead of after the episode has been built.
//
// Routes (all GET):
//   /health                    -> "reanime-hls ok"
//   /reanime/media.m3u8?d=<T>  -> the media playlist of one track (the video, or one audio track)
//
// <T> is base64url of JSON: { k: "<key url>", i: "<IV hex, optional>",
//   p: "<segment url up to and including 'seg-'>", m: "<text between the index and the dot>",
//   e: "<one letter per segment: its extension>",
//   d: "<durations: run-length coded, microseconds in base 36: '<dur>[*<count>]', comma separated>" }
// A segment URL is p + index + m + "." + extension(e[index]).
//
// Keep the copy of this code in worker.js in step with this file.

var EXT_BY_LETTER = { w: "webp", p: "png", t: "ts", j: "jpg", g: "jpeg", i: "image", m: "m4s", a: "aac" };

function b64urlDecode(d) {
  var b64 = String(d || "").replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  if (typeof Buffer !== "undefined") return Buffer.from(b64, "base64").toString("utf8");
  var bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function safeUrl(u) {
  u = String(u || "");
  if (!/^https:\/\/[^\s"]+$/.test(u)) throw new Error("bad url");
  return u;
}

function parseRuns(text) {
  var runs = [], total = 0, max = 0;
  String(text || "").split(",").forEach(function (part) {
    var f = part.split("*");
    var sec = parseInt(f[0], 36) / 1e6, n = f.length > 1 ? parseInt(f[1], 10) : 1;
    if (!(sec > 0) || !(n > 0)) throw new Error("bad durations");
    runs.push([sec, n]);
    total += n;
    if (sec > max) max = sec;
  });
  return { runs: runs, total: total, max: max };
}

function mediaPlaylist(t) {
  if (!t || typeof t !== "object") throw new Error("bad track");
  var exts = String(t.e || "");
  var dur = parseRuns(t.d);
  if (dur.total !== exts.length) throw new Error("segment count mismatch");
  var out = ["#EXTM3U"];
  if (t.k) out.push('#EXT-X-KEY:METHOD=AES-128,URI="' + safeUrl(t.k) + '"' + (t.i ? ",IV=0x" + String(t.i).replace(/[^0-9a-fA-F]/g, "") : ""));
  out.push("#EXT-X-VERSION:6", "#EXT-X-TARGETDURATION:" + Math.ceil(dur.max), "#EXT-X-MEDIA-SEQUENCE:0", "#EXT-X-PLAYLIST-TYPE:VOD", "#EXT-X-INDEPENDENT-SEGMENTS");
  var prefix = safeUrl(t.p), mid = String(t.m || "").replace(/[^\x21-\x7e]/g, "");
  var idx = 0;
  dur.runs.forEach(function (r) {
    for (var c = 0; c < r[1]; c++, idx++) {
      var ext = EXT_BY_LETTER[exts.charAt(idx)];
      if (!ext) throw new Error("bad extension code");
      out.push("#EXTINF:" + r[0].toFixed(6) + ",", prefix + idx + mid + "." + ext);
    }
  });
  out.push("#EXT-X-ENDLIST");
  return out.join("\n") + "\n";
}

// -> { status, type, body }
function renderReanime(pathname, d) {
  try {
    if (pathname === "/health") return { status: 200, type: "text/plain", body: "reanime-hls ok" };
    if (pathname !== "/reanime/media.m3u8") return { status: 404, type: "text/plain", body: "not found" };
    return { status: 200, type: "application/vnd.apple.mpegurl", body: mediaPlaylist(JSON.parse(b64urlDecode(d))) };
  } catch (e) {
    return { status: 400, type: "text/plain", body: "bad request: " + e.message };
  }
}

if (typeof module !== "undefined") module.exports = { renderReanime: renderReanime };
