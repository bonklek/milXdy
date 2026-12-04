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
