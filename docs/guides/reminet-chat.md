# RemiNet Chat User Guide

RemiNet Chat provides a docked RemiliaNET chat client and an X Messages integration.

## Where To Find It

- Enable **RemiNet Chat** from Apps & Features.
- Open **RemiNet Chat** from the side rail.
- On supported X Messages routes, use the **RemiliaNET Chat** entry for the larger chat surface.

## Common Tasks

- Confirm the official **Remilia account** status before opening chat.
- Use the docked panel for recent messages, live updates, reactions, pokes, allowlisted media and pfp.remilia.net avatar previews, and profile lookups.
- Reaction counts appear pressed when your account is included, and clicking the count continues to toggle that reaction.
- Scroll to the oldest loaded messages and click **Show more** to load another batch of older history.
- Use minimized mode when you want chat present without taking over the page.
- If chat does not connect, use **Connect** or **Reconnect** and confirm the
  `remilia:chat.read` and `remilia:chat.write` abilities, then refresh X/Twitter.

## Notes

Official API-v1 REST history and text/reply posting are the source of truth.
The WebSocket is a temporary legacy acceleration adapter: disabling or losing
it must not break REST history or text posting. Current official Chat scopes
support text and replies, not image or video uploads. The attachment control is
disabled and the panel links to the native RemiliaNET website for media sending.
Pasting an image shows an availability notice and preserves your text draft.
The retained legacy upload adapter is dormant: the background rejects upload
requests before token access or network work. Media and avatar previews are limited to allowlisted HTTPS
RemiliaNET media and `pfp.remilia.net` URLs.

On RemiliaNET global chat, hover or keyboard-focus **Last read** or **Jump to present** to reveal its dismissal control. Dismissing either removes only that marker kind for the current page document; it does not hide messages, change read history, send a request, or persist across a page navigation/reload.

## Draft emoji

Use the smile menu next to the text field in the popout or the native global chat panel.
Choose an emoji to insert it at the cursor or replace the current selection. The draft
keeps focus and waits for you to send it. The menu uses the browser’s keyboard and
screen reader controls. It stays out of private conversations and unrecognized composers.

## reminet-mute add-on

The optional **reminet-mute** add-on hides chosen users and keywords in RemiNet
global chat, in your browser only. It is off by default.

- Turn it on from the **Mute** control in the chat popout side rail, or with the
  **reminet-mute add-on** setting on the RemiNet Chat app card.
- In the popout, the Mute panel adds and removes muted `~handles` and blocked
  keywords (**contains** by default, or **whole word**), pauses filtering, and
  shows how many loaded messages are hidden. While the add-on is on, hovering or
  focusing an author shows a per-author **Mute** button.
- On RemiliaNET, one **milXdy Mute** status line appears above the global-chat
  list with the hidden count and **Pause**/**Resume**. It appears only while the
  add-on is on and the native list is present.
- The popout and RemiliaNET read one local record, so list changes in the popout and pauses
  on either surface apply to both and survive reloads and
  reopening the popout. Filtering applies to official REST history, older pages,
  and live updates alike.
- **Disable** keeps your lists. **Remove add-on and clear lists** (with a
  confirmation) turns it off and deletes the lists.

Privacy and permissions: the add-on uses only extension `storage` (key
`milxdy.reminetChat.mute.v1` in local storage). It sends nothing, does not
report, block, or hide messages for anyone else, and muted users can still post.
It adds no permissions or hosts beyond RemiNet Chat's existing X and RemiliaNET
access.

Limitations: on RemiliaNET it relies on the native `.message-list` /
`.message-row` layout and `~handle` profile links. If that layout changes, rows
stay visible (filtering fails open) and global chat keeps working. Upstream
replacement modes, the built-in "Remove coal" list, statistics, and import/export
are not included.

Attribution: behavior adapted from
[veryretarted/reminet-mute](https://github.com/veryretarted/reminet-mute)
v0.13.0 (commit `69a9c66`), dedicated to the public domain under CC0-1.0. milXdy
reimplements the handle and keyword rules; it does not bundle upstream files.

## Pentatonic UX sounds (experimental)

Inspired by RemiNet v0.1's generative UX sounds, RemiNet Chat can play short
cues generated at runtime on a C major pentatonic scale (C D E G A). No audio
files are shipped or downloaded; Web Audio oscillators synthesize every note.

- **Off by default.** Turn on **Pentatonic UX sounds** on the RemiNet Chat app
  card and set its volume there. **Pentatonic ambient tones** is a separate
  opt-in with its own volume.
- Cue palette (scale steps, 0 = C4, 5 = C5, negative = lower octave):
  open chat `0 2 4` rising; close chat `4 2 0` falling; choose a reply `7`;
  confirmed send `5 7 9`; warning (message too long or rate limited) `3 3`;
  send error `1 -2`. While these cues are on, a confirmed send uses the success
  cue instead of also playing the classic sent-message sound.
- Ambient tones are slow, quiet sine tones from the octave below, spaced 6–11
  seconds apart. They start only when you open chat yourself, stop when you
  close or disable chat, and skip while the tab is hidden.
- Sounds never play before the page has had a user gesture, never queue up
  while the browser blocks audio, never play for hidden tabs or background
  polling, and rapid repeats are dropped instead of overlapping.
- With the system **reduce motion** preference, cues shorten to one note and
  ambient tones stay off.
- Every cued event also has visible status or composer text; sound is never
  the only signal. If Web Audio is unavailable, cues fail silently.
