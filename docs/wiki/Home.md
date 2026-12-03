# 1337x Steam Hover Preview wiki

Version **5.10** uses shared core **1.0.22** and adds filtering by Steam tags. See [match recovery](Match-Recovery.md) and [rating display](Rating-Display.md).


- [Search by name inside the chooser](Search-by-Name.md)
- [Why matching failed and what changed](Matching-Explained.md)
- [Markdown release checklist](../../RELEASE_CHECKLIST.md)
- [Greasy Fork changelog](../../GREASYFORK_CHANGELOG.md)
- [Choose a Steam game after a failed lookup](Match-Recovery.md)
- [Local fuzzy matching and latest fixes](Fuzzy-Matching-2026-11-04.md)
- [Reported regressions and fixes](Regressions-2026-11-04.md)
- [Delivered shared upgrades](Shared-Upgrade-Plan.md)
- [Architecture and 1337x behavior](Architecture-and-Site-Review.md)
- [Verification, timing, and AI workflow](Verification-and-AI-Workflow.md)
- [Historical audit](Review-Findings-2026-11-03.md)
- [Development commands](../../CONTRIBUTING.md)

[General title matching](General-Matching.md) explains the naming rules, broader retrieval, source-link recovery and remaining limits.

## What appears on hover

The first meaningful successful card contains actual Steam tags. There is no genre fallback. A truly cold game shows a compact loading state; unavailable tags settle explicitly with Retry tags. Reviews update independently, in the original plain Rating row (stars, positive percentage, Steam category and count) or a clear zero/error state; the review summary is not a link. Images and trailers do not hold back tags.

Use the media arrows/thumbnails, click a trailer to start playback, and expand screenshots/trailers into theatre. Screenshot theatre stays within screenshots; after leaving a launched trailer for screenshots, navigation remains within screenshots. Escape closes theatre and restores its trigger. Alt+ArrowDown enters a keyboard-opened preview.

The card retains Open on Steam and Magnet Download, including theatre actions. Magnets are extracted and opened only when clicked, with retry/source-page recovery if unavailable. Failed title matching may also read the description page for a Steam link. The native light palette and dark theme option remain supported.

Long titles wrap beside the small correction button. Open on Steam stays at the bottom-left; failed cards keep Choose Steam game… below their actions. The scripts remain separate installations with independent saved corrections.

## Filter this page by Steam tags

Hover a game and choose **Filter by tags…** after its last tag. The rating-style divider appears when the action shares a line with that tag. Select the Steam Store tags you want and choose **Apply filter**. **Match any** is the default and shows games with at least one selected tag. **Match all** requires every selected tag. The picker and result bar follow the script's theme setting, and the result bar shows which mode is active.

The picker and scan use up to 20 tags per Steam store page. The filter checks game listings on the current page, keeps the list visible until the scan finishes, and counts listings whose tags could not be verified. It reuses cached Steam data and can run with On hover only selected. **Cancel scan** stops the work, and **Clear filter** restores all rows. Navigating to another page starts with the site's full list.

**Scan page for tags** and **Apply filter** can both check two listings at a time in a background tab. The same Steam request limits and rate-limit handling apply in both tab states. The browser can still throttle or freeze hidden tabs.

Expand **Other tags on this page** to search and select verified tags from other listings, including hidden games. If the script hasn't scanned the page yet, choose **Scan page for tags** to find them while keeping the current list intact. Once the scan finishes, **Apply filter** uses those same results directly. Only new or changed listings need another lookup. Reload the page to start a fresh scan, which can still reuse the Steam cache.

## Background loading and cache

The userscript menu offers Nearby rows (default), Entire page, or On hover only. The first two warm actual tags even in a runnable hidden tab, with one hidden request worker. Nearby rows covers the current viewport and roughly 600 px around it. A sleeping/frozen/discarded/closed tab stops or pauses work; cached records already saved persist. Independently installed site scripts have separate storage.

Real tags are fresh for 24 hours and can be shown stale for up to 7 days while refreshing. Reviews refresh after 15 minutes for new/unknown/upcoming releases and 3 hours for established games. Cached genres from the old versions are not migrated into tag data.

## Correct a match or diagnose a problem

On a successfully matched card, use Wrong game? at the right of the title to choose a candidate or enter the correct Steam AppID/store URL. Corrections are validated, source-specific, persistent, resettable, and exportable/importable through the manager menu. Verified DLC parents lead to the main game consistently.

Failed finds replace Retry lookup with Choose Steam game…. It opens available suggestions or manual Steam AppID/URL entry, with explicit guidance when no suggestions exist. Successful matches retain Wrong game?. Ambiguous results open candidate choices directly.

Use the manager menu for settings, Clear cached Steam data, match correction import/export, or diagnostics. Clearing data preserves intentional corrections; use Reset match to remove one. A Steam provider outage is shown separately from no reviews/no confident match.

Eligibility uses explicit Games categories/icons first, with uploader/release hints on mixed pages. A new mirror still needs compatible metadata and markup. A numeric link alone does not establish that a row is a game.

The release checklist records the checks for 5.04. The earlier matching verification covers 5.03. [Release checklist](../../RELEASE_CHECKLIST.md) · [5.03 matching verification](general-matching-verification.json)
