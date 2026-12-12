# Maxxer Unfollow Suggestions Investigation

Issue: #33 "Investigate unfollow suggestions using Maxxer signals" (0.2.6 Social Tuning).

Result: a narrow suggestion is possible. It must use local data only, be opt-in, be explainable and never act for the user. A prototype with these limits ships behind the **Unfollow suggestion hints** setting in **Add-ons > Bundled apps > Milady Maxxer**. It is off by default.

## What Maxxer knows today

| Signal | Source | Scope | Fit for unfollow suggestions |
| --- | --- | --- | --- |
| Avatar is or is not Milady | Local ONNX classifier (`detection.ts`), binary Milady model | Per avatar URL, in-memory LRU of 1,000 | Usable, but this is one weak signal about one image |
| Manual Milady list, always-show list | `chrome.storage.sync` settings | Per browser profile | Strong keep signals |
| RemiStats beetles | Existing `reminetIdentity:getProfile` background lookup | Per handle, session cache | Strong keep signal. Looked up only when beetle handling is on |
| Caught, `postsLiked`, `postsMatched`, `lastMatchedAt` | `matchedAccounts` in `chrome.storage.local`, scoped per X account | Only accounts that matched at least once | Keep signals. They exist only for Milady matches, so they say nothing about non-Milady accounts |
| Collected avatars (`seenCount`, `heuristicMatch`) | `collectedAvatars`, scoped per X account | Avatars seen on processed surfaces | Exposure count only, with no engagement data |
| Whether you follow an account | X's DOM only: the `-unfollow` control or the "Follows you" indicator in user cells | Visible cells only | Reliable only on your own `/<you>/following` list. Timeline posts rarely expose follow state |

What Maxxer does not know:

- the full following graph (the extension has no follow-list API and should not scrape one in the background);
- how much you interact with non-Milady accounts (XP and likes are tracked only for Milady matches);
- whether an account is a real friend, a colleague or someone you follow for work.

## Findings

1. The only reliable follow evidence is X's own **Following** button in user cells on your own Following page. Timeline-based guessing would be wrong too often to be useful.
2. Maxxer signals are mostly positive signals: they show why to keep an account. The only negative signal is that the classifier did not recognize the avatar as Milady, which is weak and says nothing about the person. A suggestion must therefore be phrased as "no Maxxer signal", never as a judgment of the account.
3. Interaction-based ranking, such as "you never like their posts", needs engagement tracking for all accounts. That is a new data-collection surface, so it is out of scope for a local prototype.
4. Facelord Fixer candidates (#19) should not feed unfollow suggestions. Combining "looks like a real person" with "suggest unfollowing" is the kind of opaque judgment the issue's acceptance criteria rule out.
5. Bulk actions and automatic unfollowing are rejected. They are irreversible from the extension's point of view, can trigger X rate limits or account flags, and go against the acceptance criteria.

## Prototype behavior

- Setting: `unfollowSuggestions` (sync, default `false`). Kept accounts: `unfollowKeepHandles` (sync).
- Runs only on the signed-in account's own `/<handle>/following` page (`isOwnFollowingPath`), and only inside the existing user-cell processing. It adds no inference, network request or scan.
- A cell gets a small **No Maxxer signal** chip next to X's Following button only when all of these are true:
  - X shows its unfollow control for the account, which is explicit follow evidence;
  - the local classifier produced a score and did not match Milady;
  - there is no keep reason.
- Keep reasons, any of which suppresses the chip: you pressed Keep, the account is on the always-show list, it follows you, it is on the Milady list, it has a Milady avatar or beetles, it is caught, or you liked its Milady posts.
- Explainability: the chip tooltip lists the exact reasons from `explainUnfollowSuggestion` and says that milXdy never unfollows anyone.
- Reversibility: **Keep** hides the chip for that handle and stores it in **Kept usernames**, which you can edit in settings. Turning the setting off removes all chips. The extension never clicks Follow or Unfollow.

Code: `src/apps/milady-maxxer/shared/unfollow-suggestions.ts` holds the pure decision logic and tests. `src/apps/milady-maxxer/unfollow-hints.ts` holds the chip DOM. The hook is `updateUnfollowHint` in `content.ts`.

## Open questions before going further

- Should keep reasons include recent non-Milady interaction? This would need a privacy review and a new local data store.
- Is a per-account list view in the Maxxer panel useful? It would need persisted follow evidence, which the prototype deliberately does not store.
- Live QA is needed on X's current Following page markup, for chip placement next to the `-unfollow` button and for the "Follows you" indicator inside user cells.
