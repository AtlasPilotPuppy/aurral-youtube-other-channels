import { execFile } from "node:child_process";
import { readdir, rename } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/u;
const DEFAULT_EXCLUDED =
  "karaoke, remix, cover, reaction, jukebox, nonstop, non stop, medley, instrumental, full movie, mashup, slowed, reverb, 8d";

// Marks are kept after non-Latin letters: they are part of the word in Devanagari and many other scripts.
const fold = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .toLowerCase();

const words = (value) =>
  fold(value)
    .replace(/&/gu, " and ")
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean);

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const next = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = row[j];
      row[j] = next;
    }
  }
  return row[b.length];
}

// "matware" and "matwale", "saigal" and "sehgal": the same word spelled twice in Latin letters.
function sameWord(wanted, found) {
  if (wanted === found) return true;
  if (wanted.length < 5 || found.length < 5) return false;
  return distance(wanted, found) <= (wanted.length >= 7 ? 2 : 1);
}

// "Do Naina Matware (From "My Sister")" is the song "Do Naina Matware".
export function coreTitle(title) {
  return String(title ?? "")
    .replace(/\s*[([][^)\]]*[)\]]/gu, " ")
    .split(/\s+[-–—|]\s+/u)[0]
    .replace(/\s+/gu, " ")
    .trim();
}

export function readSettings(settings = {}) {
  const number = (value, fallback, min, max) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
  };
  return {
    lengthToleranceSeconds: number(settings.lengthToleranceSeconds, 5, 1, 30),
    // Aurral gives a boolean setting the value false until it is turned on, so the safe behaviour is what false means.
    requireArtistName: settings.allowUnnamedArtist !== true,
    maxResults: Math.round(number(settings.maxResults, 3, 1, 10)),
    excluded: String(settings.excludeWords || DEFAULT_EXCLUDED)
      .split(",")
      .map((word) => fold(word).trim())
      .filter(Boolean),
  };
}

// Judges one upload for one track. Returns why not, or a score.
export function judge(track, video, config) {
  const wanted = words(coreTitle(track.title)).filter((word) => word.length >= 2);
  if (!wanted.length) return { ok: false, why: "the track has no title" };
  const text = words(`${video.title} ${video.channel}`);
  const titleWords = words(video.title);
  const missing = wanted.filter((word) => !titleWords.some((found) => sameWord(word, found)));
  if (missing.length > (wanted.length >= 4 ? 1 : 0)) return { ok: false, why: `title lacks ${missing.join(" ")}` };
  // Whole words, so "(Karaoke)" and "karaoke," count as much as " karaoke ".
  const haystack = ` ${titleWords.join(" ")} `;
  const asked = ` ${words(track.title).join(" ")} `;
  for (const word of config.excluded) {
    const phrase = ` ${words(word).join(" ")} `;
    if (phrase.trim() && haystack.includes(phrase) && !asked.includes(phrase)) return { ok: false, why: `title has "${word}"` };
  }
  if (video.liveStatus && video.liveStatus !== "not_live" && video.liveStatus !== "") return { ok: false, why: "a live stream" };
  if (!track.durationMs || !video.durationSec) return { ok: false, why: "no length to compare" };
  const gap = Math.abs(video.durationSec - track.durationMs / 1000);
  if (gap > config.lengthToleranceSeconds) return { ok: false, why: `length differs by ${Math.round(gap)}s` };
  const artistWords = words(track.artist).filter((word) => word.length >= 3 && !["the", "and", "various", "artists"].includes(word));
  const artistSeen = artistWords.some((word) => text.some((found) => sameWord(word, found)));
  if (config.requireArtistName && artistWords.length && !artistSeen) return { ok: false, why: "the artist's name is not on the upload" };
  const score = 100 - gap * 4 + (artistSeen ? 15 : 0) + (/\b(audio|official|full song)\b/u.test(fold(video.title)) ? 5 : 0);
  return { ok: true, score };
}

async function ytdlp(args) {
  const { stdout } = await run("yt-dlp", ["--no-warnings", ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 45_000 });
  return stdout;
}

async function searchVideos(query) {
  const stdout = await ytdlp(["--flat-playlist", "--dump-json", "--no-download", `ytsearch8:${query}`]);
  return stdout
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const entry = JSON.parse(line);
        const id = String(entry.id || "").trim();
        if (!YOUTUBE_ID.test(id)) return [];
        return [{ id, title: String(entry.title || ""), channel: String(entry.channel || entry.uploader || ""), durationSec: Number(entry.duration) || 0, liveStatus: String(entry.live_status || "") }];
      } catch {
        return [];
      }
    });
}

export async function findUploads(track, settings) {
  const config = readSettings(settings);
  const title = coreTitle(track.title);
  const seen = new Map();
  for (const query of [`${track.artist} ${title}`, `${title} ${track.artist}`]) {
    if (!title) break;
    let found = [];
    try {
      found = await searchVideos(query);
    } catch {
      continue;
    }
    for (const video of found) {
      if (seen.has(video.id)) continue;
      const verdict = judge(track, video, config);
      seen.set(video.id, { video, verdict });
    }
    if ([...seen.values()].some((entry) => entry.verdict.ok)) break;
  }
  const accepted = [...seen.values()].filter((entry) => entry.verdict.ok).sort((a, b) => b.verdict.score - a.verdict.score);
  return { accepted: accepted.slice(0, config.maxResults), all: [...seen.values()] };
}

export default {
  async test() {
    const [{ stdout: version }] = await Promise.all([run("yt-dlp", ["--version"]), run("ffmpeg", ["-version"])]);
    return { message: `yt-dlp ${version.trim()} and ffmpeg are available` };
  },
  downloadSource: {
    async search({ settings, track }) {
      const { accepted } = await findUploads(track, settings);
      return accepted.map(({ video }) => ({
        id: video.id,
        title: coreTitle(track.title),
        artist: track.artist,
        album: `YouTube: ${video.channel} - ${video.title}`.slice(0, 200),
        durationMs: video.durationSec * 1000,
        format: "m4a",
        data: { id: video.id, title: coreTitle(track.title), artist: track.artist, album: track.album ?? "" },
      }));
    },
    async download({ result, directory }) {
      const { id, title, artist, album } = result.data;
      if (!YOUTUBE_ID.test(String(id))) throw new Error("This is not a YouTube video");
      await ytdlp(["-f", "bestaudio[ext=m4a]/bestaudio", "--no-playlist", "-o", `${directory}/%(id)s.%(ext)s`, `https://www.youtube.com/watch?v=${id}`]);
      const file = (await readdir(directory)).find((name) => name.startsWith(id) && !name.includes(".tagged."));
      if (!file) throw new Error("yt-dlp saved no audio file");
      const extension = file.split(".").pop();
      const tagged = `${id}.tagged.${extension === "m4a" ? "m4a" : "mka"}`;
      // The upload's own tags name its channel. The plugin vouches that it is this song, so the file says so.
      await run("ffmpeg", ["-y", "-v", "error", "-i", `${directory}/${file}`, "-vn", "-c", "copy", "-metadata", `title=${title}`, "-metadata", `artist=${artist}`, "-metadata", `album=${album}`, "-metadata", `comment=youtube-other-channels ${id}`, `${directory}/${tagged}`]);
      await rename(`${directory}/${tagged}`, `${directory}/${id}.${tagged.split(".").pop()}`);
      return { path: `${id}.${tagged.split(".").pop()}` };
    },
  },
};
