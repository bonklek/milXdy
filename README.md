<p align="center">
  <img src="assets/brand/milxdy-home-logo-wide.png" alt="milXdy full logo" width="640">
</p>

# milXdy

milXdy is a browser extension for X/Twitter. Read posts and articles aloud, look up Remilia Wiki entries without leaving your feed, and turn a post into an image with Share Kit.

**[Download 0.2.5 · Reader Voice](https://github.com/bonklek/milXdy/releases/tag/v0.2.5)** · [Installation and updates](docs/getting-started/INSTALL_AND_UPDATE.md) · [User guide](docs/guides/README.md)

## Inside 0.2.5

Open **Appearance** to start with a preset, change fonts and colors, and preview a sample post before applying your changes.

![Chromium 0.2.5 Appearance settings with the Balanced preset selected and a live preview](docs/releases/previews/0.2.5/visual-settings.png)

In **Audio**, adjust reading speed and volume separately from interface sounds. You can enable playback buttons on posts and choose whether to skip ads.

![Chromium 0.2.5 Audio settings with sound controls and Read Aloud playback options](docs/releases/previews/0.2.5/audio-settings.png)

<details>
<summary><strong>Preview the 0.2.6 beta · Social Tuning</strong></summary>

The [0.2.6 beta branch](https://github.com/bonklek/milXdy/tree/codex/social-tuning-0.2.6) organizes settings by topic. Open **Feed & social** to find video and GIF controls, account display options, discovery settings and usage reminders. These changes are available as a [source build](#development). The stable download above still uses the 0.2.5 layout.

![Chromium 0.2.6 beta showing the settings sidebar and Feed and social topics](docs/releases/previews/0.2.6-beta/feed-and-social.png)

</details>

## Quick Install

Download the archive for your browser and extract it to a permanent folder. milXdy is distributed through GitHub.

- **[Chrome, Brave or Edge](https://github.com/bonklek/milXdy/releases/download/v0.2.5/milXdy-0.2.5-chromium.zip)** — Open the browser’s extensions page (in Chrome, `chrome://extensions`), enable **Developer mode**, choose **Load unpacked** and select the extracted folder.
- **[Firefox or Waterfox 140+](https://github.com/bonklek/milXdy/releases/download/v0.2.5/milXdy-0.2.5-firefox.zip)** — Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the extracted `manifest.json`. Repeat after restarting the browser. Remilia Login is available on Chromium only.

Refresh open X/Twitter tabs after installation. Choose Lite, Balanced or Full during setup.

**Upgrading from 0.2.4 on Chromium?** [Check the extension ID first](docs/getting-started/INSTALL_AND_UPDATE.md#before-upgrading-chromium-from-024). If it matches, update the existing folder and reload. If it differs, follow the guide to export your appearance and performance settings before switching. The October experimental build also reports 0.2.5, so it requires a manual update.

## Features

- **Remilia Wiki**: inline Remilia Wiki concept links, hover previews, a docked Wiki side-rail app, Link Later, and Grok-assisted wiki drafting workflows.
- **Post-reading**: read-aloud controls for X/Twitter posts with optional quote, link, image alt text, OCR, and custom local TTS support.
- **Reader Voice and audio export**: native X Article reading, reviewed browser-voice DM playback, and review-first long-form audio export through a configured local speech backend.
- **Apps & Features and side rail**: shared management surface for first-party app panels, feature modules, app enablement, rail pinning, and first-run Lite/Balanced/Full setup.
- **Post-Factory**: quick replies, native X Drafts routing, Remibooru reaction search and attachment, and explicit Remilia Maker/CHEESEWORLD handoffs from composer and reply controls.
- **Share Kit**: reviewed Tweet PNG previews, visual controls, copy/download/browser sharing, optional watermarking, and deliberate RemiNet Chat staging.
- **Pets Maker**: optional, disabled-by-default catalog add-on that can fetch public Maker traits by family and NFT number, then turns an explicitly selected Maker PNG and reviewed traits into a validated local pet-request ZIP.
- **RemiNet Connector**: RemiStats badges, score/beetle/poke icons, RemiliaNET pokes with sound, incoming poke indicators, optional RemiNet Chat, and tooltip/sound options.
- **Remilia account connection**: explicit Remilia Login in the Chromium release, background-only credentials, and typed API-v1 access for supported account, stats, poke, Beetle, and chat features. Firefox remains keyless and fails closed for authenticated features. During the temporary dual-auth holdover, native Beetle actions use a separate RemiliaNET website sign-in; see [account access](docs/getting-started/REMILIA_ACCOUNT.md).
- **Beetol Game**: official Beetle state/card reads plus clearly separated
  legacy Hunt, Claim and Craft actions that require a separate RemiliaNET website sign-in.
- **Maxxer**: local avatar classification, Milady effects, tiered card themes, level badges, and legacy Miladymaxxer import.
- **Miladychan Portal**: docked Miladychan board, thread, post, and media browsing with local watched threads, explicit `milXdy`-pseudonymous text-only posting, and native-site fallback.
- **Music**: docked local music library, playlists, ISRC enrichment, QR import/export, and metadata-based local radio sessions.
- **Health**: beta diagnostics and bug-report actions for GitHub or X.

## Documentation

Start with the general docs, or jump directly to the guide for the app or feature you are using.

### General Docs

- [Docs index](docs/INDEX.md)
- [Install and update](docs/getting-started/INSTALL_AND_UPDATE.md)
- [Full user guide](docs/guides/README.md)
- [Troubleshooting](docs/getting-started/TROUBLESHOOTING.md)
- [Privacy and permissions](docs/getting-started/PRIVACY_AND_PERMISSIONS.md)
- [App SDK and Local Add-ons](docs/sdk/APP_SDK_OVERVIEW.md)
- [Add-on catalog submissions](docs/contributors/ADD_ON_CATALOG_SUBMISSIONS.md)
- [milXdy setup and guides](https://bonklek.github.io/milXdy/)
- [Add-ons Catalog](https://bonklek.github.io/milXdy/addons/) — Pets Maker, Post-Factory, and Share Kit inventory; Pets Maker and Share Kit are selectable, while Post-Factory remains clearly marked under review
- [App SDK](docs/sdk/APP_SDK.md)
- [Roadmap](docs/roadmap/ROADMAP.md)
- [Contributing](docs/contributors/CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

### App And Feature Guides

| Guide | What it helps with |
| --- | --- |
| <img src="assets/brand/milxdy-logo-square.png" alt="" width="20"> [Apps & Features and side rail](docs/guides/apps-hub-and-side-rail.md) | Enable apps/features, pin rail icons, choose Lite/Balanced/Full setup, and manage the dock. |
| <img src="assets/brand/milxdy-logo-square.png" alt="" width="20"> [Root Visual Enhancements](docs/guides/root-visual-enhancements.md) | Appearance presets, visual polish, sounds, notifications, and performance-related visual behavior. |
| <img src="assets/brand/milxdy-logo-square-bevel.png" alt="" width="20"> [Post-Factory](docs/guides/composer-kit.md) | Use quick replies, native Drafts, Remibooru reactions, and reviewed Maker handoffs. |
| <img src="assets/brand/milxdy-logo-square-bevel.png" alt="" width="20"> [Share Kit — Tweet PNG](docs/guides/tweet-png.md) | Review and export local PNG images or stage one deliberately in RemiNet Chat. |
| <img src="catalog/assets/addons/pets-maker.svg" alt="" width="20"> [Pets Maker](docs/guides/custom-pet-export.md) | Install the optional add-on, declare Maker traits, and export a validated local pet-request ZIP. |
| <img src="assets/apps/wiki-sidebar/remilia-wiki-favicon.png" alt="" width="20"> [Remilia Wiki Hyperlinks](docs/guides/remilia-wiki-hyperlinks.md) | Inline wiki links, hover previews, match limits, debug mode, and link styling. |
| <img src="assets/apps/wiki-sidebar/remilia-wiki-favicon.png" alt="" width="20"> [Remilia Wiki Sidebar](docs/guides/remilia-wiki-sidebar.md) | Docked wiki browsing, Link Later, wiki link routing, and Grok-assisted article prompts. |
| <img src="assets/apps/post-reading/post-reading-logo.png" alt="" width="20"> [Post-reading](docs/guides/post-reading.md) | Read-aloud controls, voices, quote reading, OCR, link previews, and docked playback. |
| <img src="assets/apps/remistats/star.svg" alt="" width="20"> [RemiStats](docs/guides/remistats.md) | RemiStats badges, score context, beetle icons, poke icons, tooltips, sounds, and cooldowns. |
| <img src="assets/apps/milady-maxxer/milady-logo.png" alt="" width="20"> [Milady Maxxer](docs/guides/milady-maxxer.md) | Maxxer effects, local detection, card themes, XP behavior, whitelist handles, and manual handles. |
| <img src="assets/apps/beetol/icons/hunt-beetle.png" alt="" width="20"> [Beetol](docs/guides/beetol.md) | Beetol panel setup, official state/card reads, legacy-action labels, and shared Remilia account abilities. |
| <img src="assets/apps/remistats/star.svg" alt="" width="20"> [RemiNet Chat](docs/guides/reminet-chat.md) | Official REST history/text posting, X Messages integration, reactions, attachments, and temporary legacy realtime/media adapters. |
| <img src="assets/apps/miladychan-portal/notification-icon.png" alt="" width="20"> [Miladychan Portal](docs/guides/miladychan-portal.md) | Board browsing, thread reading, local watched threads, explicit `milXdy`-pseudonymous text-only posting, media previews, and native Miladychan links. |
| <img src="assets/apps/music/milxdy-music-logo.png" alt="" width="20"> [Music](docs/guides/music.md) | Local library indexing, playback queue, playlists, QR metadata sharing, ISRC enrichment, and radio sessions. |

## Development

Use Node.js 24 and npm 11. For the beta, check out `codex/social-tuning-0.2.6` before installing dependencies.

```sh
git clone https://github.com/bonklek/milXdy.git
cd milXdy
# Optional beta build
# git switch codex/social-tuning-0.2.6
npm ci
npm run typecheck
npm run build:profiles
```

Load `dist/chromium` or `dist/firefox/manifest.json` using the steps above. Reloading the extension clears its Remilia connection. Reconnect from milXdy when needed. The website session is separate.

Release history is in [CHANGELOG.md](CHANGELOG.md).

## Credits And Upstream Projects

milXdy integrates and adapts code, assets, behavior, or concepts from these upstream projects:

- **Miladymaxxer**: original repository `remiliacorp/miladymaxxer`.
- **RemiStats Extension**: original repository `erc1337-Coffee/remistats_extension`.

Other integrated or local feature areas include Remilia Wiki linking, Post-reading/Tweet Reader, and Beetol Game. Preserve upstream license notices when publishing release archives or source snapshots.

## License

VPL for this repository unless otherwise noted. Upstream and bundled dependencies retain their own license terms. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
