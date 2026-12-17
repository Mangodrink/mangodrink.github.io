# Mango's Doom Playtest

An unofficial playtest build of a **Doom of Mokhaiotl, delve 8** practice encounter, made by Mango
([Mangodrink](https://github.com/Mangodrink)) before proposing it to Scim.GG.

**Play it:** <https://mangodrink.github.io/doom/>

Based on [Scim.GG](https://github.com/scimgg/scimgg), an open-source OSRS combat simulator (MIT). This is not
Scim.GG and is not affiliated with it: please send playtest reports here, not to Scim.GG's Discord or issue
tracker.

## Reporting a problem

Open a [playtest report](https://github.com/Mangodrink/mangodrink.github.io/issues/new/choose). The most useful
reports name the moment in the fight, say what the game does instead, and link a clip.

## What's in it

The whole simulator, with the Doom of Mokhaiotl added as a delve 8 practice start (the acid a run brings to
delve 8 by default, or a clean floor; the Wiki's Max Ranged or Budget setup; Restart fight for a new attempt).
Its facts, open questions and policies are in
[`docs/encounters/doom-facts-spec.md`](./docs/encounters/doom-facts-spec.md),
[`doom-open-questions.md`](./docs/encounters/doom-open-questions.md) and
[`doom-policy.md`](./docs/encounters/doom-policy.md). Known gaps are listed under open question 19.

## How it's built

Every push to `main` builds the site with GitHub Actions (`npm ci`, `npm run setup`, `npm run build`) and
publishes `dist/` on GitHub Pages. The game cache is downloaded and trimmed during the build; it is never
committed. Scim.GG's own README, with its development commands, is kept at
[`docs/scimgg-README.md`](./docs/scimgg-README.md).

## License

The code is MIT ([LICENSE](./LICENSE)), copyright Scim.GG contributors and the contributors to this build. The
exceptions in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) keep their own terms: OSRS Wiki data is
CC BY-NC-SA 3.0 (non-commercial), and vendored code keeps its licence. RuneScape and Old School RuneScape are
trademarks of Jagex Ltd; game names, the game cache and everything built from it, and the item icons belong to
Jagex. This is an unofficial fan project, not affiliated with or endorsed by Jagex or Scim.GG.
