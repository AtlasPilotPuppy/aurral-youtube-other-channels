import { test } from "node:test";
import assert from "node:assert/strict";
import { coreTitle, judge, readSettings } from "../index.js";

const config = readSettings({});
const track = { artist: "K.L. Saigal", title: 'Do Naina Matware (From "My Sister")', durationMs: 185000 };
const upload = (over = {}) => ({ title: "My Sister KL Saigal Do naina matware", channel: "amrutvani2", durationSec: 182, liveStatus: "", ...over });

test("a title's film credit is not part of the song", () => {
  assert.equal(coreTitle('Do Naina Matware (From "My Sister")'), "Do Naina Matware");
  assert.equal(coreTitle("Raga Malkauns - Khyal in Vilambit Ektal"), "Raga Malkauns");
});

test("an upload by any channel is accepted when title, length and artist match", () => {
  assert.equal(judge(track, upload(), config).ok, true);
});

test("a spelling variant of a word is the same word, a different word is not", () => {
  assert.equal(judge(track, upload({ title: "Do Naina Matwale - K.L. Saigal (Sehgal)" }), config).ok, true);
  assert.equal(judge(track, upload({ title: "Do Naina Kajrare - K.L. Saigal" }), config).ok, false);
});

test("a length outside the tolerance is refused, a wider tolerance accepts it", () => {
  assert.equal(judge(track, upload({ durationSec: 195 }), config).ok, false);
  assert.equal(judge(track, upload({ durationSec: 195 }), readSettings({ lengthToleranceSeconds: 12 })).ok, true);
  assert.equal(judge({ ...track, durationMs: null }, upload(), config).ok, false);
});

test("the artist's name must be on the upload unless that is turned off", () => {
  const anonymous = upload({ title: "Do naina matware", channel: "old songs" });
  assert.equal(judge(track, anonymous, config).ok, false);
  assert.equal(judge(track, anonymous, readSettings({ allowUnnamedArtist: true })).ok, true);
});

test("karaoke, covers and the like are skipped unless the track asks for them", () => {
  assert.equal(judge(track, upload({ title: "Do Naina Matware karaoke K.L. Saigal" }), config).ok, false);
  assert.equal(judge({ ...track, title: "Do Naina Matware (Karaoke)" }, upload({ title: "Do Naina Matware karaoke K.L. Saigal" }), config).ok, true);
  assert.equal(judge(track, upload({ liveStatus: "is_live" }), config).ok, false);
});

test("Devanagari titles keep their vowel signs: the same song matches, another does not", () => {
  const hindi = { artist: "Naveen Kumar", title: "हनुमान चालीसा", durationMs: 240000 };
  const video = (title) => ({ title, channel: "Naveen Kumar", durationSec: 240, liveStatus: "" });
  assert.equal(judge(hindi, video("हनुमान चालीसा | Naveen Kumar"), config).ok, true);
  assert.equal(judge(hindi, video("लता मंगेशकर सलिल चौधुरी गीत संग्रह Naveen Kumar"), config).ok, false);
});

test("the settings Aurral sends for an untouched plugin keep every safety on", () => {
  // Aurral sends false for a boolean nobody turned on, and nothing useful for an empty number or text field.
  const untouched = readSettings({ allowUnnamedArtist: false, lengthToleranceSeconds: "", maxResults: null, excludeWords: "" });
  assert.equal(untouched.requireArtistName, true);
  assert.equal(untouched.lengthToleranceSeconds, 5);
  assert.equal(untouched.maxResults, 3);
  assert.ok(untouched.excluded.includes("karaoke"));
  assert.equal(readSettings({ allowUnnamedArtist: true }).requireArtistName, false);
});

test("settings fall back to safe defaults when they are missing or out of range", () => {
  assert.deepEqual(
    [readSettings({}).lengthToleranceSeconds, readSettings({ lengthToleranceSeconds: 500 }).lengthToleranceSeconds, readSettings({ maxResults: 0 }).maxResults],
    [5, 5, 3],
  );
});

test("the result carries the requested title word for word, so Aurral's own check agrees", async () => {
  const { toResult } = await import("../index.js");
  const result = toResult(track, { id: "abcdefghijk", title: "My Sister KL Saigal Do naina matware", channel: "amrutvani2", durationSec: 182 });
  assert.equal(result.title, 'Do Naina Matware (From "My Sister")');
  assert.equal(result.data.title, 'Do Naina Matware (From "My Sister")');
  assert.equal(result.artist, "K.L. Saigal");
});

test("words run together, or spelled by sound, are still the song", () => {
  const ghazal = { artist: "K.L. Saigal", title: "Mara Ba Ghamza (Persian Gazal)", durationMs: 187000 };
  assert.equal(judge(ghazal, upload({ title: "Maraba Ghamza", channel: "K.L Saigal - Topic", durationSec: 187 }), config).ok, true);
  const song = { artist: "K.L. Saigal", title: 'Pyari Pyari Suraton (From "Dushman")', durationMs: 190000 };
  assert.equal(judge(song, upload({ title: "Pyaari Pyaari Sooraton - K.L. Saigal", durationSec: 191 }), config).ok, true);
  assert.equal(judge(song, upload({ title: "Pyari Pyari Dilbar - K.L. Saigal", durationSec: 191 }), config).ok, false);
});

test("a track with no length is refused unless that is turned on, and then needs the artist and a song-sized upload", () => {
  const unknown = { artist: "K.L. Saigal", title: "Mara Ba Ghamza", durationMs: null };
  const video = upload({ title: "K L Saigal sings Mara Ba Ghamza", durationSec: 209 });
  assert.equal(judge(unknown, video, config).ok, false);
  const allow = readSettings({ allowUnknownLength: true });
  assert.equal(judge(unknown, video, allow).ok, true);
  assert.equal(judge(unknown, upload({ title: "Mara Ba Ghamza all songs", channel: "old songs", durationSec: 209 }), readSettings({ allowUnknownLength: true, allowUnnamedArtist: true })).ok, false);
  assert.equal(judge(unknown, upload({ title: "K L Saigal Mara Ba Ghamza", durationSec: 3170 }), allow).ok, false);
});

test("when YouTube cannot be searched the plugin says so instead of finding nothing", async () => {
  const { findUploads } = await import("../index.js");
  const broken = async () => { throw new Error("Sign in to confirm you are not a bot"); };
  await assert.rejects(findUploads(track, {}, broken), /not a bot/u);
  const found = await findUploads(track, {}, async () => []);
  assert.deepEqual(found.accepted, []);
});
