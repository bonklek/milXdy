# Milady Maxxer User Guide

Milady Maxxer applies Max mode styling, optional Milady image detection, XP behavior, cards, badges, and the Maxxer side panel.

## Where To Find It

- Open the extension popup.
- Use the **Maxxer** tab for Maxxer behavior.
- Enable and pin **Maxxer** from Apps & Features to use the side panel.

## Common Tasks

- Use **Milady effects** for the normal match experience.
- Use **Debug** only when checking detection markers and scores.
- Use **Off** to disable Maxxer behavior.
- Choose a **Card theme** for tier styling.
- Enable **RemiStats beetle users** to treat accounts with RemiStats beetle data as Maxxer matches.
- Add **Whitelist handles** to exclude accounts from normal scoring or XP behavior.
- Add **Manual Milady handles** when an account should always count as a Milady match.

## Collection handling

The collection settings in **Add-ons > Bundled apps > Milady Maxxer** set how each collection looks on timeline posts:

- **Milady collection** (Milady avatars and the Milady list): Maxxed cards (default), Lower tier (silver card only) or Neutral (no card).
- **Beetle collection** (RemiStats beetle users): the same choices. This applies only when beetle users are included.
- **Everyone else**: Neutral (default), Lower tier (dimmed until hover) or Minimized. A minimized post shows a placeholder with a **Show** button that reveals it again.

The packaged classifier recognizes Milady avatars only, so no other NFT collection is offered. Treatments change presentation only: catches, XP and stored account data stay the same. Always-show usernames are never changed. Beetle users are never minimized or hidden, even when beetles are not a Maxxer collection. Detection keeps its existing bound of one inference at a time with a 1,000-avatar cache, and runs only while Maxxer is on.

## Facelord Fixer (experimental)

Facelord Fixer is off by default. Turn it on with the **Facelord Fixer** setting in **Add-ons > Bundled apps > Milady Maxxer**:

- **Minimize post**: replaces the post with a placeholder. **Show** reveals it for this view and **Not a facelord** adds the account to the never-fix list.
- **Kagamify avatar and name**: shows a generated Kagami-style avatar and a Milady-style name such as `kagami ✿ 0412`.
- **Scramble to default avatar and name**: shows a default-style avatar and a generated `user########` name.

Accounts are selected in two ways:

- **Facelord always-fix usernames**: a manual list that always applies.
- **Facelord full-name detection**: an optional heuristic. It selects an account only when the existing Milady classifier scored the avatar as not Milady, the avatar is not X's default image, and the display name reads like a plain personal full name, with no emoji, digits or brand words. The packaged model has no face class, so this is a name signal and not face recognition. Expect some misses and false positives.

Exemptions always win: the never-fix list, Always-show usernames, Maxxer collection members (Milady avatars, Milady list, beetle users) and your own account, unless **Facelord Fixer on my posts** is on.

To recover from a false positive, use the ↺ button next to a substituted name or **Not a facelord** on a minimized post. Both add the account to **Facelord never-fix usernames**, which you can edit in settings. To undo every change at once, set Facelord Fixer to Off or turn Maxxer off. Changes affect only how timeline posts look in this browser: the original markup stays in place, and no X data or account is changed. Hover cards, profile pages, notifications and DMs are not changed. Facelord Fixer reuses the classifier result Maxxer already computes, so it adds no image inference. Minimize mode checks RemiStats to protect beetle owners. An incomplete lookup leaves the post visible.

## Unfollow suggestions (experimental)

When **Unfollow suggestion hints** is on in **Add-ons > Bundled apps > Milady Maxxer**, your own Following page marks followed accounts that have no Maxxer signal with a **No Maxxer signal** chip. Hover the chip to see the reasons. Press **Keep** to hide it for that account. Kept accounts appear under **Kept usernames**. milXdy never unfollows anyone. For details, see [the investigation notes](../reference/MAXXER_UNFOLLOW_SUGGESTIONS.md).

## Successful poke counts

The Maxxer panel shows successful outgoing RemiStats/RemiNet pokes sent through milXdy, how many were directed to already tracked profiles, and the last success time. The official background API success is the counting boundary. Cooldown, authentication, network and other failed attempts do not count; repeated copies of one success receipt do not add another count. Existing successful-poke XP behavior is unchanged.

Counts belong to the X account active when the request starts. A response arriving after an account switch remains with the initiating account. Without a known X account, no unscoped poke history is created. If the optional poke summary cannot load, XP and collection still load; the panel shows **Poke statistics are unavailable**, disables reset and offers **Retry poke statistics**. It never presents a failed read as an empty history. The panel’s **Reset poke counts** asks for confirmation and preserves XP, likes, collection and other accounts. In-flight results from before a reset are excluded even after the service worker restarts.

Totals and last-success time stay locally until reset or extension data is cleared. No target handles, names, message contents or per-target history are retained. Up to 256 receipt hashes support a 90-day duplicate window; expired hashes are removed on the next update/reset. A bounded high-water mark prevents evicted receipts from being replayed. Reset preserves this temporary duplicate protection. This is a local summary, not a server leaderboard or an incentive to bypass cooldowns.

Future local statistics panels can use `readPokeStatistics(storage, xAccountScope)` from `src/apps/milady-maxxer/shared/poke-statistics.ts`; it exposes only totals, last-success and reset timestamps.

## Notes

Avatar inference runs locally in the extension context using packaged model assets. Some supporting identity context can come from RemiStats, RemiliaNET, and public Ethereum RPC services.
