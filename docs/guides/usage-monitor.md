# Usage Monitor User Guide

Usage Monitor is an opt-in app that shows how much time you spend on X/Twitter. It can show a gentle check-in and apply an optional calm-down preset after the thresholds that you choose. It is off by default. It never locks you out.

## Turn It On

- Open X/Twitter.
- Click **Apps** in the milXdy side rail to open Apps & Features.
- Find **Usage Monitor** and click **Enable**. The extension popup has the same toggle.
- Optional: pin it to the side rail. Click the **Usage** rail item to open the stats panel.

To turn it off, disable it in Apps & Features or in the popup. When you disable it, all timers and listeners stop. Any active preset and nudge are removed immediately. The same occurs when you leave X/Twitter.

If you select the **Full** setup preset in Apps & Features, Usage Monitor is enabled with the other Full apps. The preset review lists it before you apply the preset.

## What Is Tracked

Usage Monitor counts time only while an X/Twitter tab is visible and focused, and while you have scrolled, clicked, or typed in the last 90 seconds. It records:

- active minutes for each local calendar day
- approximate scrolling minutes, from passive scroll and wheel timestamps
- the number of sessions each day (a new session starts after 15 minutes without activity)
- the times at which a session or daily threshold was crossed

It does **not** read or store post text, handles, DMs, URLs, images, videos, or account identifiers.

## Where It Is Stored

All data stays in this browser's extension storage (`chrome.storage.local`):

- `milxdy.usageMonitor.stats`: daily totals, kept for 14 days
- `milxdy.usageMonitor.state`: the current session, snooze, pause, and preset-restore state
- the settings keys `milxdy.usageMonitor.enabled`, `sessionMinutes`, `dailyMinutes`, `nudges`, and `preset`

Usage Monitor makes no network requests and needs no extra permissions.

## Thresholds And Nudges

Set the thresholds in the stats panel or in the extension popup:

- **Session threshold**: active minutes in one session (default 45). Use 0 to turn it off.
- **Daily threshold**: active minutes today (default 120). Use 0 to turn it off.
- **Show gentle nudges**: turn the check-in card on or off.

When you cross a threshold, a small character card shows a short check-in. Choose one of these:

- **Thanks**: closes the card. It does not come back for this session (session threshold) or for today (daily threshold).
- **Snooze 15 min**: closes the card and reminds you once more after 15 minutes if you are still scrolling.
- **No more today**: pauses all nudges until tomorrow. Click **Resume nudges** in the panel to undo this.

The card animation follows your system reduced-motion setting. It is static in Performance mode **Fast**.

## Presets After A Threshold

The **After a threshold** setting can apply one reversible change after a threshold is crossed:

- **Grayscale page**: shows the page in black and white.
- **Soften feed images**: reduces the saturation and brightness of images and videos in posts.
- **Hide images and videos**: hides post media. The text, layout, and navigation stay unchanged.
- **De-emphasize feed posts**: dims posts until you point at or focus one.
- **Calm animations and milXdy sounds**: stops page animations and transitions, and silences milXdy cue sounds. Your saved volumes do not change.

While a preset is active, a badge at the bottom of the page names it. Click **Restore** on the badge or **Restore page** in the panel to remove it for the rest of the session. Disabling Usage Monitor also removes it.

## Reset

- In the stats panel, click **Reset stats** and then **Confirm reset**. This deletes all usage history and the session state.
- The Apps & Features reset action for Usage Monitor restores the default settings and also clears the usage history.
