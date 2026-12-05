# FacingFace Website — test and release notes

**Status: source redesign complete; unpublished sample preview available; not a deployed or native release.** Tested in the Manus Ubuntu sandbox on 3 December 2026 using Node 22.23.4 and the existing lockfile. Start with `START_HERE-WEBSITE-REDESIGN-2026-12-03.md`.

## Results recorded

`npm ci` completed using the original package/lockfile. `npm run check` passed. `npm run build` passed for both the website and existing Express entrypoints. Vite reports the existing large-bundle warning: the main minified JS chunk is about 1.89 MB and the emoji chunk about 518 KB. This is a performance warning, not a build failure, and no unsupported claim of a faster signed-in bundle is made.

The full Vitest suite reports **512 tests: 494 passed, 0 failed, 18 skipped**. All original functional assertions remain. The three Home-menu tests had obsolete literal expectations for the old grid width, old theme variable names and a wrapper without identity props; those design-only assertions were updated to the approved layout. Four new redesign contracts cover member scope/theme/accessibility hooks, reactions/totals/controls, Latest/discovery behavior and preview isolation. Skipped tests are not counted as passed or represented as live integration coverage. The first run during concurrent implementation had three old-layout assertion failures; the final current-source suite is clean.

The parent-run full-interface Chromium checks recorded **50 passed cases, 0 remaining failures and 0 page errors**. These exercise the actual React components through the isolated fixture API, not the production backend. The first expanded run passed 46 cases; four harness failures were corrected and rechecked: two cold-compilation navigation timeouts, an assertion that mistakenly counted only links although Home is a button, and an outside-click target covered by the open menu. No product behavior was weakened to make those checks pass. `qa/results/browser-initial-run.json`, `browser-results.json` and the targeted recheck log preserve that distinction.

Responsive cases covered Home, own profile and other-member profile at **320, 375, 390, 430, 768, 1024 and 1440 CSS pixels**. Checks included no document horizontal overflow, the 64px header and rendered post cards. All five themes were checked on feed/profile at 390 and 1440px. Interaction checks covered six mobile destinations; account theme changes, outside close, Escape and focus restoration; sample people search; Latest default and deliberate For You selection; Public default without audience prompting, two-choice audience menu and manual Private selection; extra composer tools and persisted text draft; seven reaction choices and fixture-refetched selection; visible reaction totals, bookmark toggle, comments and share/reshare controls; own-profile edit/cancel; other-profile relationship controls and absence of owner-only viewer data; and visitor/member visual-scope separation.

A separate navigation-component harness also exercised intermediate breakpoints, desktop chat-tray dispatch, scroll-hidden inert/visibility, direct-message dock exclusion and native billing gating. Its results are supplementary component-level evidence, not a substitute for a real native wrapper check.

The shared palette calculation checks **30 text/surface pairs** across the five themes. Brand, body and muted text tokens on card/canvas surfaces meet at least **4.82:1** in that calculation. This is not a full WCAG certification: contrast in every historic media/dialog state, assistive technology and physical-device interaction still require manual review. Focus indicators and reduced-motion handling are provided.

The independent read-only source review found no confirmed new production-runtime blockers. It traced preserved routes, queries/mutations, feed order/pagination/native guards, privacy defaults, profiles and Page/Public Group isolation. Its two remaining Following-label findings were corrected to Fol.ing. See `qa/IMPLEMENTATION-REVIEW.md`.

## Source preservation and sample boundaries

All **339 original files** are retained. Existing runtime backend source, database schema, package manifests/lockfile, Vite configuration and `render.yaml` compare unchanged with the supplied cumulative archive. The original Page/Public Group backend and content/link policies are unchanged. `qa/results/baseline-comparison.json` and `protected-files.json` record the comparison. Production build output was checked for preview fixture identifiers and the injected sample label; none were found.

The sample preview is visibly labelled and has no real authentication, live database, storage, push service or call service connection. Its API ends locally. Invented profile counts, unread badges, comments and posts are test fixtures. Unsupported actions fail explicitly; supported sample mutations are process-memory only. Empty news, galleries and ancillary fixtures should not be mistaken for deleted product features. The lake photo is preview-only licensed sample media, credited in `qa/README.md` and the preview label. Actual user content is not replaced.

## Required before an actual release

On an authorized staging deployment with test accounts, verify real login/logout and cookie behavior in the website and WebView, cross-user feed/profile permissions, Public versus Private visibility, Page/Public Group feed isolation and URL/media behavior, persistence after reload, moderation, search/badges and pagination. Exercise photo/video/audio/document uploads, crop and histories, polls, scheduled posts, drafts, stories/reels, downloads, sharing, push, messages and audio/video calls through the existing backend.

Use physical iPhone and Android devices to verify safe-area insets, soft keyboard/composer behavior, camera/photo permissions, media playback/upload, native share sheet, deep links, scroll-hide navigation, accessibility, calls and the separately saved iOS momentum change. Chromium width emulation does not verify WebKit, momentum or native bridges. No such physical-device or live-backend pass is claimed here.

No deployment, database migration, native binary generation, TestFlight upload or Apple App Review submission was performed. Existing live apps are unchanged. Do not describe this ZIP or its screenshots as an uploaded TestFlight build. The prior saved native momentum change remains separate; there is no new IPA, AAB or APK in this website-only archive.

## Evidence and reruns

`qa/results/` contains final test/build/typecheck reports, comparison hashes, palette ratios and browser case results. `qa/screenshots/` contains labelled sample website previews. `qa/preview.mjs`, `qa/browser_checks.py` and `qa/check_palette.py` make the UI checks reproducible. Python browser checks require Playwright and `/usr/bin/chromium`; neither is added as a production dependency. Run `node qa/preview.mjs` only for isolated preview/QA. Actual production commands remain the unchanged `npm run build` and `npm start`.
