# FacingFace readability — test and release notes

**Source amendment verified on 5 December 2026; not a live or native release.** See `START_HERE-READABILITY-UPDATE-2026-12-05.md` for the current handoff. Historical 3 December evidence remains unchanged in its original locations.

## Fresh results

| Check | Result |
| --- | --- |
| Existing locked dependency installation | `npm ci` completed; package and lockfiles unchanged |
| TypeScript | `npm run check` passed after final JSX changes |
| Existing full regression suite | 512 tests: **494 passed, 18 skipped, 0 failed** |
| Production build | Website and both existing Express entrypoints built successfully; rebuilt after final CSS safeguards |
| Integrated sample UI | **39 cases passed; 0 remaining failures; 0 page errors** after targeted rechecks |
| Production/source preservation | All 375 baseline files retained; 400 original ZIP entries retained; 93 protected backend/config files unchanged |
| Production preview-marker scan | No injected sample label, fixture identities or synthetic news strings found in production frontend output |

Two old visual grid assertions were updated from the fixed 216px/700px layout to the requested bounded flexible columns. No functional assertion was removed. The static review found no confirmed handler/route regression in its inspected snapshot; it clearly predates the last measured typography safeguards. Parent final QA covers those later edits.

## UI coverage and corrections

Home and account-menu checks cover **1919, 1536, 1280, 1024, 768, 390 and 320 CSS pixels**, with rendered post text/name/metadata sizes, single 64px header, bounded flyouts and no document horizontal overflow. Wide feed measurements confirm the old 700px cap is removed and the new maximum remains bounded. English and invented Nepali news/long-name content were checked. Own/other profile cases cover 320, 390 and 1536px.

Zoom cases model 125%, 150% and 200% reflow by selecting the corresponding CSS viewport width of a 1920px screen. Separate root-font cases exercise 125% and 200% text scaling at 1536, 768, 390 and 320px. These are layout/text simulations, **not a claim of browser-toolbar zoom, Safari/WebKit or physical-device verification**.

The first run passed 33/34 cases, with a real 322px document width at 320px/200% text. Diagnostics identified a too-wide heading word and enlarged avatar/header geometry. The final member-scoped safeguards allow heading wrapping, bounded avatar children and post-header wrap; the mobile wordmark ellipsizes instead of overlapping tools. No global document-overflow hiding was added.

A stronger follow-up dock assertion detected that “Messages” needed more intrinsic width. After adjusting item minima and whole-word labels, the final checks confirm all six routes fit at normal 320px, enlarged dock words are not clipped, and the final destination is reachable by component scrolling. The initial and intermediate reports remain alongside the final merged `browser-results.json`; failures were fixed, not removed or reclassified as passes.

Expanded account-menu Birthday/Event/Security/Delete-account/Blocked/Support links were inspected without activating sensitive actions, including 320px/200% text. A 390px/200% text case uses synthetic `999+` action counts and verifies the reflowed row/control bounds. Sample interactions verify the six mobile destinations, five themes, Escape/focus restoration, Public default and manual Private choice, composer input size, deliberate feed-mode change, seven reaction choices, saving and comments. No real post was published.

## Source and release boundaries

All backend runtime, database/schema, authentication, package/lockfiles, Vite/Render and native integration source are unchanged against the intact 3 December cumulative source ZIP (SHA-256 `7df60de0aa4fdc2c9ba988d17388f22e3d37e31753786ed2275a7891d44b364d`). Changed application files are presentation CSS plus typography/class hooks in Feed/PostCard. The QA harness now contains invented English/Nepali news with reserved `.invalid` URLs; production news settings are untouched.

The existing build warns about large main/emoji chunks. The unchanged locked dependency tree also reports **27 npm audit findings: 7 low, 11 moderate, 7 high, 2 critical**. These are inherited dependencies, not resolved by this typography task; assess and remediate separately before a live release. No potentially breaking upgrade was attempted.

Real account authentication/permissions, persistence, uploads, calls, push, moderation, device keyboard/safe areas, Safari/WebKit/native scrolling and native bridges still require authorized staging and physical-device checks. Skipped tests are not counted as passes. The source review and Chromium sample checks are not accessibility certification or live-backend/native approval.

No Render deployment, production database access/migration, native binary creation, TestFlight upload or Apple metadata/review action occurred during this amendment. The preview remains explicitly sample-only and unpublished.
