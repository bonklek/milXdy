# Release Process

This document covers the reproducible public build and release mechanics available to contributors.

## Start a release branch

The first commit on a new release-integration branch must align `package.json` (`version`, `extensionVersion`, and `appSdkVersion`), `package-lock.json`, the extension manifest template, current App SDK declarations/templates, and candidate release notes to the branch version. Run `npm run verify:release` before creating the release QA baseline; it rejects a `release-<version>` branch whose declared versions disagree.

Before feature work begins, run `npm run build:all`, `npm run package:release`, `npm run verify:release:checksums`, and `npm run verify:release:reproducible`. Record the fresh Chromium/Firefox archive names and checksums with the initial QA-host identity. Never carry the prior release's ZIPs, checksum manifest, or QA provenance forward as the new release baseline.

## Maintainer Setup

Before a public beta release, confirm the GitHub repository endpoint in:

- `src/platform/background/update-check.ts`

The public beta endpoint should be:

```ts
export const GITHUB_RELEASES_API_URL = "https://api.github.com/repos/bonklek/milXdy/releases?per_page=20";
```

Release tags should be semantic versions with an optional `v` prefix, such as `v0.2.1`. The normal in-extension update channel tracks normal published GitHub releases and ignores drafts/prereleases. Mark a release as a GitHub prerelease only when it is meant for an experimental channel or manual tester handoff outside the normal update path. Release assets should use predictable `milXdy*.zip` names. The manifest version in `assets/extension/manifest.json` is the installed version used for comparison.

## Build

Use Node 24 and Chrome for the browser fixtures. Set `CHROME_PATH` if Chrome
is outside the default macOS location. The DM highlight check needs Python
with Pillow installed. Set `PYTHON` to that environment’s interpreter.
`npm ci` builds the Post-Factory bundle used by TypeScript and the tests.

```powershell
npm ci
npm run verify:release:gates
```

For reproducible release archives, use the npm lockfile as the canonical dependency input (`npm ci` in clean release environments) and run packaging through the checked-in Node scripts. `scripts/release/package-release.mjs` writes ZIP files with sorted entries, normalized permissions, forward-slash paths, deterministic deflate output, and a fixed timestamp from `SOURCE_DATE_EPOCH` when set. If `SOURCE_DATE_EPOCH` is unset, the release tooling uses its built-in fixed timestamp so repeated packages from the same `dist` tree are byte-for-byte identical.

`scripts/release/verify-reproducible-release.mjs` compares the checked release archives against two freshly packaged deterministic archive sets from the same `dist` tree. Keep `npm run verify:release:reproducible` in the final gate whenever release packaging, browser builds, copied assets, or archive metadata changes.

`npm run verify:build:reproducible` separately compiles each release target twice
into fresh temporary directories and compares their deterministic ZIP hashes.
It leaves normal `dist` and `release` outputs untouched. Keep source fixed during
the check and run it after `npm ci` with Node.js 24 and npm 11. It verifies
repeatability with that source and installed dependency tree; it does not prove
agreement across independent machines or dependency installations.

The release build emits one normal Chromium build under `dist/chromium` and
the Firefox compatibility build under `dist/firefox`. Lite, Balanced, and Full
remain setup choices inside the extension, not separate public downloads.
There is no separate beta-named Chromium build or archive.

The Chromium profile is declared in `assets/extension/profiles/chromium.json`.
It retains public client ID `tpa-milxdy`, issuer
`https://www.remilia.net/oidc/realms/remilia`, authorization scope `openid`,
extension ID `idlmhjcedjkmbkndigbiobfjadhlmgki`, redirect path `remilia-oauth`,
and exact callback
`https://idlmhjcedjkmbkndigbiobfjadhlmgki.chromiumapp.org/remilia-oauth`.
The former beta's public key and callback are preserved so existing beta users
keep the same extension identity when updating in place.

Developer QA defaults to a separate key and no login client. Use
`npm run qa:build:release` only for explicit QA of the registered release identity;
its output is labeled **milXdy Release QA**. Never load it alongside the normal
release as a second extension with the same identity. Firefox remains keyless
and uses the documented compatibility-only acceptance matrix. No profile may
contain a client secret or signing private key.

## Snapshot Builds

Use the `Snapshot Build` GitHub Actions workflow when accumulated changes on `main` are worth testing before the next release. Snapshots are temporary workflow artifacts for power users and reviewers; they are not GitHub Releases, are not part of the normal update channel, and should not be advertised as stable releases.

Use a short label such as `0.2.2-snapshot-1` or `app-sdk-windowing`. The workflow packages Chromium and Firefox ZIPs plus the checksum manifest from the selected commit. Prefer running snapshots from `main` after the relevant pull requests have merged.

Use release candidates, such as `v0.2.2-rc.1`, only when the release scope is nearly frozen and the build needs a stable prerelease page with notes.

Required outputs include:

- `dist/chromium/content.js`
- `dist/chromium/background.js`
- `dist/chromium/popup.js`
- `dist/chromium/remilia-login-client.json`
- `dist/chromium/features/wiki.js`
- `dist/chromium/features/post-reading.js`
- `dist/chromium/features/remistats.js`
- `dist/chromium/features/miladymaxxer.js`
- `dist/chromium/features/beetol.js`
- `dist/chromium/features/reminetChat.js`
- `dist/chromium/worker.js`
- `dist/chromium/ocr.html`
- `dist/chromium/ocrHost.js`
- `dist/firefox/manifest.json`

Disabled feature bundles should not be downloaded or parsed on initial page load. The build script includes smoke checks to keep large feature implementation strings out of the bootstrap.

## Checks

To build and validate release archives:

```powershell
npm.cmd run verify:release:gates
```

`verify:release:gates` rebuilds the profile matrix, runs the project checks, packages both browser archives, verifies checksums, and confirms reproducible output. Version-specific commands such as `verify:release:gates:020` are retained only for compatibility with their historical release line.

For releases that include the Remilia API migration, the current gate also
verifies the migration documentation/evidence schema and scans the extracted
contents of both archives twice in deterministic order. The scan fails on
private-key material, JWT/bearer-like credentials, client-secret assignments,
machine-specific user paths, Codex worktree paths, and retired session-login UI
copy. Its ignored local report contains only archive/file paths, byte counts,
SHA-256 hashes, and the reproducible report hash.

Also verify:

- `git status --short`
- app version in `package.json`
- extension version in `assets/extension/manifest.json`
- release archives in `release/milXdy-<version>-chromium.zip` and `release/milXdy-<version>-firefox.zip`
- SHA-256 checksum manifest in `release/milXdy-<version>-checksums.sha256`
- reproducibility verification with `npm run verify:release:reproducible`
- changelog entry
- version-specific release notes, such as `docs/releases/RELEASE_NOTES_0.2.1.md`
- safe-update instructions
- no personal identifiers or secrets in source/docs
- no local browser caches or machine-specific test output in source or release archives
- `npm.cmd run verify:remilia-migration:live` passes against the exact integrated
  source commit after both browser matrices are observed and recorded
- `npm.cmd run verify:remilia-migration:artifacts` passes after release archives
  are packaged
- `.gitignore` contains secret-file rules for `.env`, `.env.*`, `!.env.example`, `*.pem`, `*.key`, `*.p12`, and `*.pfx`
- GitHub release state matches the intended update channel: normal published releases for the normal updater, prereleases only for experimental tester builds

## Push Policy

Do not push unless the repository owner explicitly approves the push.

`main` is the shared integration branch and may be ahead of the latest public release. Contributors should branch from `main` and open pull requests back to `main`. Public releases are fixed by tags, release notes, and GitHub Release assets, not by holding `main` at the latest shipped version.

Use release branches only when stabilizing or hotfixing a release line. Merge or cherry-pick accepted release fixes back to `main` so future feature work does not fork from stale release code.

## Post-publication closeout

After publishing, verify that `origin/main`, the release tag, GitHub Release,
archive names/checksums, changelog, roadmap, and release notes all name the same
version. Then inspect the exact GitHub milestone for that version. Close the
milestone only after it has zero open issues and every non-shipped item has an
explicit deferred destination. Confirm the milestone reports `closed` before
calling the release workflow complete; do not leave the just-shipped milestone
open for a later release steward to discover.
