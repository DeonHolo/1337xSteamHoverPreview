# Changelog

## 5.10

- Filter the current page by Steam tags. Match any is the default, with Match all available.
- Scan the page to find and search tags from other games, including hidden listings. Starting a scan leaves the list intact until you apply a filter.
- Keep scans running when you switch tabs and reuse the completed scan when you change filters on the same page.

## 5.09

- Keep Choose Steam game open when the expanded chooser moves above the pointer or the pointer crosses other game titles.
- Dismiss the chooser by selecting a game, using Cancel or Escape, or clicking outside. Cancel pending searches when dismissed.

## 5.04

Changes since public version 5.03.

- Fix hover previews for listings whose repack tags or version notes are cut off.

## 5.03

Changes since public version 5.02.
- Improve matching across game titles with cut/edition labels, joined words, punctuation and minor spelling errors.
- Recover renamed or localized games from a Steam link in the torrent description when name matching fails; offer choices when several games are linked.
- Reduce false matches with demos, prologues and similarly named games.

## 5.02

Changes since public version 5.01.

- Recognize Disco Elysium as Disco Elysium – The Final Cut using its verified Steam identity.
- Improve edition matching so Skyrim Special Edition matches directly while original Skyrim, Special Edition and VR stay separate.

## 5.01

Changes since public version 5.00.

- Move Wrong game? to the right of the game title, keeping Open on Steam at the bottom-left.
- Allow long game titles to wrap beside the correction button, including on narrow screens.

## 5.00

Changes since public version 4.1.

- Show actual Steam tags in the first useful preview, without temporary genre replacements or needing a second hover.
- Improve preview loading and cached repeat hovers, with priority for the game you are browsing.
- Repair Steam review retrieval, including recently released games, and show clearer no-review and unavailable states.
- Improve title matching for typos, punctuation, release suffixes, commercial editions and localized names; follow verified DLC links to the base game.
- Search by name inside Choose Steam game… or Wrong game?, select from closest-name suggestions, and save the correct game for future visits. AppID and Steam URL entry are also available.
- Add a Settings entry in the userscript manager’s extension menu for nearby/page/on-hover preloading, preview theme and review filtering, plus tools to manage saved matches and cached data.
- Improve keyboard access to previews and focus handling during actions.
- Use a small Steam logo for the store action.
