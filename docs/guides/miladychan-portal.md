# Miladychan Portal User Guide

Miladychan Portal browses public Miladychan boards, threads, posts, and media from the shared side rail.

## Where To Find It

- Enable and pin **Miladychan** from Apps & Features.
- Open **Miladychan** from the side rail on X/Twitter or from the filtered launcher on `boards.miladychan.org`.

## Common Tasks

- Browse active board summaries for configured Miladychan boards.
- Open a board to view its thread list.
- Open a thread to read posts and media previews.
- In a thread, the upper-left back button names its board (for example, **← /milady/**) and returns to that board. The thread title controls put a **↖** board-back button immediately beside **JUMP**; the Portal header retains the native-tab button beside refresh.
- In a thread header, click **Watch this thread** to save it to the local-only watched-threads list on the Portal home view. When the Portal is opened or refreshed, its dock icon shows the number of newer posts found in watched threads; opening a watched thread marks its loaded posts seen. Watching does not poll, notify, or use an account/session.
- On a board or thread, write a text-only post, review the visible poster name (default: `milXdy`), then click **Post**. A final dialog confirms the visible destination immediately before submission. Use the header's native-tab button for CAPTCHA, media, session-bound, or full-board behavior.
- In a thread, use the down-arrow **JUMP** control beside the title to reach the latest post; the bottom reply composer has a matching up-arrow **JUMP** control to return to the title. Click a post number to focus the bottom reply form with that post's `>>123` reference format. Visible `>>123` references in posts are links that jump to the loaded post.
- Adjust the panel layout and theme; these choices are stored locally.
- The Portal home view shows **Active now**: threads with a post in the last 15 minutes, built only from the board catalogs it already loaded. Each item names its board, and watched threads show their `(+N new)` count.
- Click **Deck** in the Portal header to follow up to 4 boards or threads side by side. Use **+ Deck** on a board header or thread header, or start with a board chip in the empty deck. Each column header names its board or thread and links to the native page. Use **◀**/**▶** to reorder, **×** to remove, and **N new · seen** to clear new-activity markers. Thread columns show the opening post and the latest 50 replies; click **Reader** (or a post number) to open the full thread in the reader, where the existing confirmed post form lives. Press Alt+Left/Right to move keyboard focus between columns.
- The deck refreshes manually (**Refresh all** or the header refresh button) unless you choose **Live: 30s/1m/2m**. The deck and live interval are stored locally only.

## Deck refresh and safety

- Data source: the same public JSON the Portal already reads (`/json/boards/<board>/catalog` and `/json/boards/<board>/<thread>` on `boards.miladychan.org`), through the existing extension fetch path. The deck adds no hosts, permissions, accounts, or streaming connections.
- Polling is opt-in and bounded: at most 4 columns, one request per column per pass, requests issued one at a time, and the next pass is scheduled only after the previous one finishes. The interval never drops below 30 seconds.
- Live refresh runs only while the deck view is open and the browser tab is visible. Closing or minimizing the Portal, leaving the deck view, or hiding the tab pauses it.
- Failed passes (offline, rate limited, upstream errors) slow the interval exponentially up to 5 minutes. Deleted or pruned threads stay as a column with a recoverable message until you remove them.
- First load of a column is a baseline; only posts or threads that appear after that are marked new. New-activity state lives in memory for the session.
- The deck never posts, reacts, or signals presence. Posting stays an explicit action in the reader's confirmed post form; native Miladychan remains available for everything else. Poster names are shown as Miladychan returns them and are never linked to X/Twitter or extension identity.

## Notes

The portal's direct text-only submit uses no Miladychan session, RemiNet login, cookies, tokens, X/Twitter, wallet, or extension identity. It never uploads media. Failed submissions and the user-selected watched-thread list are retained locally; watching never creates background requests, notifications, or cross-device syncing. Native Miladychan remains available for CAPTCHA, session-bound, media, unsupported-board, and full-board behavior.

Choose **Compact** in the deck toolbar to reduce spacing. Choose it again to
restore regular density. This preference stays in local deck storage.
