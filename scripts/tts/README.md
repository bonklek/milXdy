# Timed speech for Post-reading

The built-in reader and the external milXdy add-on accept audio plus timing data from a loopback HTTP service. Browser speech remains available without a service. The optional bridge below runs one trusted local executable per request. The supplied example uses a Mac's installed voices. Any operating system with Node 24 and a compatible executable can run the bridge.

## Try a Mac voice

From the milXdy checkout on macOS 13 or later with Swift installed, run these commands.

```sh
mkdir -p tmp
swiftc -O scripts/tts/macos.swift -o tmp/reader-voice
TTS_VOICE=Samantha node scripts/tts/serve.mjs tmp/reader-voice
```

1. Load a development build containing these changes. In Post-reading settings select **Custom HTTP endpoint**.
2. Enter `http://127.0.0.1:8787/speak` and choose **Use endpoint boundaries** under **Custom timing**.
3. Read a short public passage. Pause in a long word, then resume. Seeking within an already timed chunk should reuse the same recording.
4. Stop the bridge with Ctrl+C. Switch back to browser speech to read without it.

Choose an installed voice by name or identifier with `TTS_VOICE`. The example expects mono float PCM and produces a 16-bit WAV. It applies the requested rate within Apple's supported range. Playback applies volume. The gateway accepts a single request at a time and has a 27-second process limit. The Mac adapter allows 25 seconds for rendering. Long chunks or slow voices can exceed that limit. Use a persistent loopback service for expensive models.

## Connect another engine

Either run your own loopback endpoint or pass an executable path to `node scripts/tts/serve.mjs`. The bridge sends one JSON object on standard input and expects one JSON response on standard output. Keep diagnostics off standard output.

```json
{"text":"Hello world.","rate":1,"volume":1,"voiceURI":null}
```

Return the audio and its markers from the same synthesis pass. This example uses a placeholder for the encoded WAV.

```json
{
  "audioContentType": "audio/wav",
  "audioBase64": "<base64 WAV bytes>",
  "boundaries": [
    {"charIndex":0,"charLength":5,"elapsedTime":0.18,"endTime":0.52},
    {"charIndex":6,"charLength":6,"elapsedTime":0.8,"endTime":1.27}
  ]
}
```

- Each marker uses seconds from the start of the final decoded recording, including leading silence. The field `time` is accepted as an alias for `elapsedTime`. If a word has no `endTime`, its fill uses the next onset or the end of the recording. Fill between markers is interpolated.
- Offsets refer to the exact submitted chunk. Set `offsetUnit` on each marker to `utf16` (default), `utf8` (bytes), or `codepoint`. A supplied `charLength` uses the same unit. Map normalized speech back to original text before returning results. For example, the words spoken for a dollar amount must point to its visible span.
- The reader groups markers by non-whitespace spans. This works for punctuation and repeated or reordered fragments of a single word. Text without spaces can form a single group. It does not provide character-accurate karaoke for such scripts.
- Include all words. For finite-duration media, incomplete or invalid maps use estimated positions based on the audio clock. The same applies when endpoint timing is off. Exact in-chunk seeking is enabled only with a validated map. When duration is unknown, complete marks still drive playback. Without complete marks the highlight waits for a finite duration. The browser must expose the target in its seekable ranges to reuse a recording.

Custom speech uses sequential requests targeting 280 UTF-16 units on browsers with Intl.Segmenter. Each response supplies a recording and its full set of timestamps. The reader prefers sentence boundaries, then words, then graphemes. A pause between requests is possible. Streaming timestamp deltas are unsupported. Browsers without Intl.Segmenter retain the standard transport and whitespace tokenization.
- For audio responses, prefer inline WAV up to 20 MiB decoded. The bridge limits requests to 1,200 UTF-16 units for interactive speech. It is not a long-form export service.

## Privacy

Only run trusted executables. The bridge listens on IPv4 loopback and allows browser requests from X, Twitter and extension origins, plus local clients without an Origin header. It does not authenticate individual callers. Any script running on an allowed origin can request synthesis while the bridge is active. Stop it when finished. The example keeps text and audio in memory. Third-party providers may have different retention policies. Never put secrets in the endpoint URL because reader settings can sync. Private messages continue to bypass HTTP synthesis. A browser voice can itself use a remote service.
