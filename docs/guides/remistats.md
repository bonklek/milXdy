# RemiStats User Guide

RemiStats adds RemiStats profile and user metrics to X/Twitter, including badges, score context, beetle indicators, and poke affordances.

## Where To Find It

- Open the extension popup.
- Use the RemiNet/RemiStats settings in the suite controls.
- Look for badges and action icons on supported X/Twitter profile, post, and user surfaces.

## Common Tasks

- Enable **RemiNet connector badges** to show score badges.
- Enable **Tooltips** for detailed RemiStats information on hover.
- Toggle **Score icon**, **Beetle icon**, and **Poke icon** independently.
- After a successful poke, visible buttons for the same account update together: a server-provided deadline starts the countdown; otherwise they show **Poked** and stay disabled to prevent a duplicate request.
- Use **Sounds** and **Sound volume** to control RemiStats effects.
- If the poke icon is missing, confirm RemiNet connector icons and **Poke icon** are enabled, then refresh X/Twitter.
- If milXdy reports a missing ability, use **Remilia account > Reconnect** and
  review `remilia:stats.read`, `remilia:notifications.read`,
  `remilia:pokes.write`, and `remilia:directory.read` as applicable.

## Notes

RemiStats continues to fetch unauthenticated public X badge/profile data from
`https://api.remistats.net/user/{x-handle}`. This is separately labeled legacy
coverage because official delegated `/me/stats` describes the connected token
user, not arbitrary visible X accounts; no Remilia bearer or refresh token is
sent to that public lookup. Official
Remilia API-v1 profile and directory endpoints resolve Remilia/X/GitHub/Discord
identities, while delegated stats, notifications, and poke endpoints use the
connected account. API-provided cooldowns and `next_allowed_at` are
authoritative; local cooldown state is only a labeled offline fallback.

Directory lookups preserve visible order, deduplicate repeated identities, and
split requests into at most 50 identifiers. Confirmed results cache for six
hours; explicit misses for 15 minutes. Network failures, omitted/invalid
results, and conflicting duplicates are retried rather than cached as misses.
An authoritative refresh can rebind a changed X handle without overwriting the
old Remilia identity record.

Notification pages use 50 results and stop after at most 100 pages. milXdy does
not store notification response bodies: it retains only bounded opaque read
keys (up to 500, for at most 90 days) so incoming-poke flags do not replay.
Successful pokes start a countdown immediately. The service's `next_allowed_at`
or `Retry-After` takes priority. When a successful response omits a deadline,
the countdown uses RemiliaNET's native 24-hour duration. A previously
authoritative unexpired deadline may appear as **offline fallback** after a
network/timeout failure.

Active poke controls appear only after the visible X/Twitter handle resolves to a confirmed RemiliaNET identity. Known public Remilia profiles show a locked poke icon when sign-in is required. Clicking it opens the extension's Remilia account settings and focuses the sign-in control; it does not send a poke or start authentication. Unknown, failed, and non-member lookups stay hidden while independent score or beetle information remains available when returned by the service.

## RemiNet Friend Status On X Profiles

Turn on **Friend status** in the RemiStats settings to see your RemiNet
relationship with the X profile you are viewing. It is off by default.

- The chip sits beside X's **Follow** button but is labeled and styled as a
  RemiNet relationship. RemiNet friendship and X following are separate.
- **RemiNet friend** means the official API reports you are friends.
- **Open RemiNet profile ↗** opens that person's RemiliaNET profile in a new tab.
  This version has no verified delegated write flow. milXdy does not send friend
  requests. You send the request yourself on RemiliaNET.
- **RemiNet: connect** means Remilia is disconnected or lacks
  `remilia:directory.read`. Connect or reconnect from the extension popup.
- **Not on RemiNet** means the official directory has no exact link for that
  X handle. milXdy never guesses from similar names.
- **RemiNet busy** and **RemiNet unavailable** report rate limits and service
  errors. They change nothing.
- Your own linked profile shows **Your RemiNet profile**.

Each visited profile sends only its X handle to the extension background. The
background resolves the handle through `POST /api/v1/directory/resolve`
(`x_handle`, exact single match) and then reads
`GET /api/v1/users/{username}` with your delegated token for the documented
`viewerContext.areFriends` and `isOwnProfile` fields. Tokens never reach the X
page. Settled states cache for two minutes in the background (per connected
account) and for one minute on the page. Directory misses cache for one minute.
The page waits 15 seconds before retrying a failure. Navigating to another profile discards in-flight
results so the earlier profile's state does not show.

## RemiNet Besties Sidebar

Turn on **Besties sidebar** in the RemiStats settings to list a viewed X
profile's RemiNet top friends in X's right sidebar. It is off by default and
works independently of **Friend status**.

- The module is labeled **RemiNet besties** and sits above X's own sidebar
  blocks. It does not change X's follow suggestions.
- It shows at most five people. Each entry shows the RemiliaNET display name
  and avatar with the confirmed X handle, and links to that X profile.
- A bestie appears only when two checks agree. First, their RemiliaNET
  profile must name exactly one X account. Second, the official directory must
  resolve that X handle back to the same RemiNet username. Ambiguous, missing,
  or mismatched links are left out. milXdy never matches by similar names.
- The module stays hidden when the profile has no RemiNet identity, no top
  friends, or no top friends with confirmed X accounts. A short note appears
  when Remilia is disconnected, rate-limited, or unavailable.

Each visited profile sends its X handle to the extension background, which
makes these official API calls with background-held credentials:

1. `POST /api/v1/directory/resolve` (`x_handle`) to find the profile owner.
2. `GET /api/v1/users/{username}` for the owner's displayed top friends.
3. `GET /api/v1/users/{friend}` for up to five friends' linked accounts.
4. One `POST /api/v1/directory/resolve` batch to confirm each X handle.

The top-friend list (`friendsDisplayed`) and linked accounts (`connections`)
are fields the profile endpoint returns but API v1 does not yet document. If
Remilia removes them, the module stays hidden. Results cache for ten minutes
in the background (per connected account) and five minutes on the page.
Missing identities cache for one minute. The page waits 15 seconds before retrying a failure. There is no
background polling. Navigating to another profile removes the module and
discards in-flight results.

## RemiNet Friend Discovery From Your X Follow Lists

Turn on **Friend discovery** in the RemiStats settings to get RemiNet friend
suggestions from the people you already follow, or who follow you, on X. It is
off by default and needs a connected Remilia account for suggestions.

How to use it:

1. Open your own X **Following** or **Followers** list and scroll as you
   normally would.
2. A **RemiNet friend suggestions** panel appears in X's right sidebar. It
   lists up to five people who have a confirmed RemiNet identity and are not
   yet your RemiNet friends.
3. Each suggestion explains why it appears. For example: "You follow each
   other on X · linked to ~name in the RemiNet directory · not yet RemiNet
   friends".
4. **Open on RemiliaNET** opens their RemiliaNET profile in a new tab, where
   you can send a friend request yourself. **Dismiss** hides that suggestion.
5. **Clear** deletes everything the feature saved. Turning the setting off
   also deletes it.

What milXdy reads from X:

- Only rows X has already rendered on your own `/{you}/following`,
  `/{you}/followers`, or `/{you}/verified_followers` page. Your account is
  taken from X's own **Profile** link in the side navigation.
- For each row: the X handle, whether X shows a **Following** button, and
  whether X shows **Follows you**. Nothing else (no bios, names, or avatars).
- Rows in X's sidebar (for example **Who to follow**) and other people's
  follow lists are ignored.
- milXdy does not call X APIs, scroll or paginate lists for you, or follow,
  unfollow, or friend anyone.

What milXdy stores (`milxdy.remistats.followGraph` in extension local
storage, never synced):

- Up to 1,500 X handles with two booleans (you follow them, they follow you)
  and when they were last seen. The oldest sightings are dropped first.
- For those handles, the matched RemiNet username, refreshed after seven days
  (one day for handles with no match).
- RemiNet friend state, display name, and avatar URL for matched usernames,
  refreshed after twelve hours.
- RemiNet usernames you dismissed (up to 500).
- Opening a different X account's lists starts a new graph. Connecting a
  different Remilia account clears friend state and dismissals.

Network use and rate limits:

- Each refresh happens at most once every 30 seconds while a follow list is
  open. It sends at most two `POST /api/v1/directory/resolve` batches of 50
  `x_handle` identifiers, and at most five
  `GET /api/v1/users/{username}` reads with your delegated token for the
  documented `viewerContext.areFriends` field. Accounts not checked yet are
  checked on later visits.
- A directory match counts only when exactly one RemiNet identity is
  returned. milXdy never matches by similar names.
- Rate limits and errors show a short note and keep the saved graph. Tokens
  never reach the X page. There is no background polling.

Not included in this version: unfollow suggestions, Milady Maxxer signals in
the ranking, or reading other people's follow graphs.
