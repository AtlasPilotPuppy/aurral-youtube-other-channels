# YouTube (other channels), a plugin for Aurral

Some music exists only as uploads by fans and archives. Old film songs and classical recordings from before the digital age are the usual case: the artist has no channel, and the only copy on YouTube sits on a channel that is not theirs. Aurral's built-in yt-dlp source takes an upload only when its channel is the artist's own, so these tracks stay missing.

This plugin is a download source that takes such an upload when it is clearly the same song. It is searched after every other source, so a better copy always wins.

## How it decides

For each track it searches YouTube with yt-dlp and accepts an upload only when all of these hold:

- **Title.** The words of the song's title are in the upload's title. A spelling variant of a word counts (`matware` and `matwale`, `Saigal` and `Sehgal`), a different word does not. A film credit such as `(From "My Sister")` is not part of the title. Devanagari and other scripts keep their vowel signs, so one Hindi title never matches another.
- **Length.** The upload is within a few seconds of the track's length. A track with no known length is never accepted.
- **Artist.** The artist's name is in the upload's title or channel name. You can turn this off for tracks whose artist is not named on the upload.
- **Not a different kind of recording.** Karaoke, remix, cover, reaction, jukebox, medley and similar words in the title skip the upload, unless the track's own title has the word.

It offers the best few. Aurral then judges them like any other source, and checks the downloaded file again.

## Why it tags the file

yt-dlp tags a download with the uploader's name as the artist and the video's title as the title, and Aurral rightly refuses a file whose tags name another artist. This plugin has already decided, by the rules above, that the upload is the requested song, so it writes the requested artist, title and album into the file's tags with ffmpeg (a copy of the audio, not a re-encode). Aurral still checks the file's length and tags afterwards. The upload's real channel and title are kept in the file's comment and shown in Manual Search.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| Length tolerance (seconds) | 5 | How far the upload's length may differ from the track's (1 to 30). |
| Accept an upload that does not name the artist | off | Off means the artist's name must be in the upload's title or channel. Turn on only for tracks whose artist is not named on any upload. |
| Accept a track whose length is not known | off | Off means a track with no length is refused. On offers an upload of 1 to 15 minutes that names the artist (always required for such a track). |
| Results offered per track | 3 | 1 to 10. |
| Skip uploads whose title has | karaoke, remix, cover, reaction, jukebox, nonstop, medley, instrumental, full movie, mashup, slowed, reverb, 8d | Comma-separated. |

## Install

In Aurral, open **Settings > Plugins**, paste `https://github.com/AtlasPilotPuppy/aurral-youtube-other-channels`, and install it. Then, on the plugin's page, press **Test** and turn the plugin on. The plugin asks to start at priority 60, above the built-in yt-dlp source (whose default is 50), so every other source is tried first. A build of Aurral that does not know that field starts it at 30, which is before yt-dlp: set it above 50 yourself on the plugin's page. Lower numbers are searched first. An empty setting uses its default, shown as grey text on the page.

It needs `yt-dlp` and `ffmpeg` on the Aurral server, which the official Aurral image has.

## What changed in 0.4.0

Found by replaying failed tracks through Aurral's own judge: the plugin offered the upload under a shortened title (`Pyari Pyari Suraton`) and Aurral compared it with the requested `Pyari Pyari Suraton (From "Dushman")`, scored 0.59 against its 0.70 minimum, and refused a correct upload. The plugin now offers the requested title and artist word for word. It also accepts words run together (`Maraba` for `Mara Ba`) and spelled by sound (`Pyaari`, `Sooraton`), can accept a track with no length when that setting is on, and reports an error when YouTube cannot be searched instead of "nothing found".

## Be aware

An upload that matches by title, length and artist can still be another take of the same song. Raise the setting's strictness (a small length tolerance, and leave "Accept an upload that does not name the artist" off) when that matters more than finding the track.

## Tests

```
node --test tests/*.test.mjs
```

The tests cover the judging rules and need no network. Plugins are in beta, and so is Aurral's plugin API, so a future Aurral release can need an update here.

## License

MIT.
