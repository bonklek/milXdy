# milXdy 0.2.5

This release adds full-page settings, Remilia Login and new reading and
sharing tools. If you installed the October experimental prerelease, update
manually. Both builds report version 0.2.5.

## Before upgrading from 0.2.4

**Check the Chromium extension ID before replacing files.** If it differs
from `idlmhjcedjkmbkndigbiobfjadhlmgki`, use **Export pack** for appearance
and performance settings. Disable the old card, keep its folder intact, and
load 0.2.5 from a separate folder. Local stats and other settings stay with
the old ID. [Follow the upgrade steps](https://github.com/bonklek/milXdy/blob/v0.2.5/docs/getting-started/INSTALL_AND_UPDATE.md#before-upgrading-chromium-from-024).

If the ID matches, update the existing folder and reload the extension.

## Downloads

- **Chrome, Brave, and Edge:** download `milXdy-0.2.5-chromium.zip`, extract it,
  and load the folder from the browser's extensions page with Developer mode enabled.
- **Firefox and Waterfox:** use `milXdy-0.2.5-firefox.zip` with temporary add-on
  loading. Authenticated Remilia Login is available in the Chromium build;
  Firefox supports public and non-authenticated features.
- Verify downloads against `milXdy-0.2.5-checksums.sha256`.

## What changed

- A full-page settings and appearance editor, an optional video post filter
  on X, and Beetol inventory and claim timers.
- Improved sign-in recovery, poke feedback, wiki previews, quick replies,
  and recovery from temporary extension errors.
- Automatic voice selection can retry with a local voice in the same language
  if a remote voice fails before playback starts.
- Official Remilia Login with PKCE, visible connection and permission states,
  and explicit reconnect and disconnect controls.
- Reorganized popup settings, clearer account status, improved navigation,
  and controls for audio and interface preferences.
- A temporary dual-auth holdover: milXdy uses Remilia Login for supported API
  features; native Hunt, Claim, and Craft use the separate RemiliaNET website
  sign-in. Connecting or disconnecting milXdy does not sign the website in or out.
- Updated RemiStats, pokes, Beetle reads, and RemiNet Chat integration with
  scoped API access and clearer service responses.
- Article reader control placement, paragraph navigation, playback status,
  and word tracking improvements.
- An explicit **Read visible messages aloud** action for supported DM
  conversations, with text review before browser-voice playback. Highlighting
  preserves the original message text, spaces, and links. Private messages
  bypass custom HTTP speech services; browser voices may use a remote service.
- Review-first audio export through a configured local speech backend.
- Share Kit text layout, rich-text and drawing controls, reviewed export,
  and composer integration improvements.
- Non-followed GIF filtering, author badge layout improvements, and native
  cheese claim streak feedback.
- Tighter package permissions and trust checks, reproducible release archives,
  and refreshed installation and account documentation.

## Browser compatibility

Browser speech depends on the selected browser voice. Audio file export needs
an audio-producing backend; native browser speech cannot export MP3.

Reloading or disabling the extension, or ending the browser session, clears
its Remilia connection and requires an explicit reconnect. Native website
sessions remain separate.

See [installation and updates](https://github.com/bonklek/milXdy/blob/v0.2.5/docs/getting-started/INSTALL_AND_UPDATE.md)
and [the Remilia account guide](https://github.com/bonklek/milXdy/blob/v0.2.5/docs/getting-started/REMILIA_ACCOUNT.md).

## Previews

**Appearance** lets you compare presets, adjust fonts and colors, and preview a sample post before applying changes.

![Full-page Appearance settings in Chromium 0.2.5](https://raw.githubusercontent.com/bonklek/milXdy/main/docs/releases/previews/0.2.5/visual-settings.png)

**Audio** puts interface sounds alongside Read Aloud controls for playback speed, volume and skipping ads.

![Audio and Read Aloud settings in Chromium 0.2.5](https://raw.githubusercontent.com/bonklek/milXdy/main/docs/releases/previews/0.2.5/audio-settings.png)
