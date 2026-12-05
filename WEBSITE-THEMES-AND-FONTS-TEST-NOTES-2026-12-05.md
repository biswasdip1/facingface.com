# FacingFace — themes and cumulative readability test notes

Tested 5 December 2026 in the existing complete source workspace. This update adds genuine White, refined midnight Dark Blue and a selectable logo-inspired Red theme, keeps the visitor landing independently blue, and accumulates the earlier uninstalled font/width update. No live deployment, database change, native/TestFlight upload or Apple action was performed.

## Verified results

| Check | Result |
| --- | --- |
| TypeScript — `npm run check` | Passed on the integrated application. |
| Full automated suite — `npm test` | 516 tests: **498 passed, 18 skipped, 0 failed**, across 32 passed and 3 skipped test files. Four new theme source contracts are included. |
| Production build — `npm run build` | Passed, including the existing Express/index and inactive-reminder bundles. |
| Final focused sample theme report | **20 cases passed, 0 failed, 0 page errors.** This is the initial 16 passing cases plus four corrected, targeted reruns—not a claim of a second full UI pass. |
| Actual computed theme surfaces | White body/App/card `#ffffff`; Dark Blue canvas `#0b1424`, card `#14243a`; Red canvas `#fff3f4`, white cards and brand `#c51c2c`. |
| Computed text/surface contrast | All **54 opaque token pairs across six themes** meet the normal-text 4.5:1 threshold; minimum **4.6406:1**, in the retained Beige theme. This is not a complete accessibility audit. |
| Theme choice and persistence | All six account-menu choices selectable, one active selection, legacy/previous classes removed and selection retained after reload. |
| Responsive sample menus | White/Red/Dark Blue tested at 1536, 390 and 320 CSS-pixel widths; all six theme swatches reachable and no document/menu horizontal overflow. |
| Retained typography | Post/menu/editable-field minimums at least 16px; documented supporting comment copy at least 14px, tested under White, Red and Dark Blue at desktop/mobile sizes. |
| Visitor blue isolation | Same blue landing palette under saved Red, Dark Blue and White at desktop/mobile widths. Actual fixture logout under saved Red also passed. |
| Decorative FacingFace background | HTTP 200 at the non-reserved `/theme-assets/` URL; browser image loading passed; opacity remains low and pointer events are disabled. Source image and built copy are byte-identical. |
| Independent source review | Passed after confirmed asset-path and Messenger text-inheritance fixes; no remaining concrete blocker found. |
| Cumulative source preservation | All 402 files / 427 entries from the delivered font ZIP remain. All 93 protected production/backend/schema/dependency/config files and seven main font/width implementation files are unchanged. Original brand assets remain unchanged. |

The computed contrast minimums by theme are White 4.8225:1, Light Blue 4.6634:1, Beige 4.6406:1, Light Dark 5.2666:1, Dark Blue 6.7300:1 and Red 4.8265:1. The measured pairs are ink, muted text and brand text against the canvas, card and brand-soft surface. Decorative gradients, logos, images and every possible dynamic post background are not covered by these opaque-token checks.

## Corrections and evidence history

The supplied logo was initially placed under `/brand/`, which the existing permanent-icon middleware reserves for a fixed whitelist. A concrete HTTP 404 was found. The unchanged decorative image was moved to `client/public/theme-assets/facingface-red-brand-reference.png`; its CSS URL was updated and HTTP/browser/build-copy checks passed. The brand middleware, permanent icons, Vite configuration and Render/runtime settings were not changed.

Source review also identified pale Dark Blue text inherited onto Messenger's pre-existing light conversation panels. Explicit dark-text wrappers were added to five light structural panels. The themed outer canvas, Red option and existing host-only routing remain; no chat handler or conversation layout was replaced.

The first new browser run passed 16 cases and reported four QA-oracle failures with no page errors. Three incorrectly expected supporting comment copy to be 16px, although the accumulated readability design intentionally uses 14px supporting copy. Their thresholds were corrected to preserve the documented typography; post/menu/editable fields still require at least 16px. The fourth looked for logout inside the desktop dropdown, although desktop deliberately places its existing Sign out control in the header. The test now uses that visible existing control and still verifies fixture logout, the visitor cookie and blue landing. **No application fonts, logout handlers or routes were changed to accommodate these test errors.**

Only those four cases were rerun; all passed and were merged with the earlier 16 passing cases. Initial and targeted results/logs remain in `qa/results/themes-2026-12-05/`. The earlier 39/39 readability sample cases remain as untouched historical evidence, not a newly rerun suite. The seven core font/width implementation files were checked byte-for-byte against that delivered source archive.

## Scope and remaining limits

The browser suite used isolated Chromium and the local `qa/preview.mjs` sample harness, which does not import the backend, read real credentials or connect to a database. The suite also blocked non-local requests and non-logout mutations. Sample users, posts and English/Nepali headlines are invented; the photograph is licensed and attributed. These screenshots are sample-interface evidence, not a live-account or native-device demonstration. Original user reference images were not reopened with file-viewing tools.

Real production posting, uploads, authentication, news ingestion, notifications, WebSockets, calling and native-device behavior were not exercised by this theme amendment. Messenger is selected by the `chat.*` host, not a `/messenger` route on the local fixture; its added text wrappers are source-contract/review evidence, not a live-chat UI test. Safari/WebKit, actual browser-toolbar zoom, native builds and Apple review are not verified here. Earlier release gates remain separate.

The production JS scan found no sample preview label, invented fixture identities or synthetic headlines. The existing large-JS-chunk warning remains. Package manifests and lockfiles are unchanged; the earlier audit's 27 findings (7 low, 11 moderate, 7 high, 2 critical) remain an inherited dependency issue, not newly fixed or freshly rescanned by this amendment. No dependency upgrades or migrations were attempted.

## Reproduction and package

With the local sample server already running, use `python3 qa/theme_checks.py`. Named-case reruns are supported and retain earlier results/screenshot references. Production commands remain `npm run check`, `npm test`, `npm run build` and the existing `npm start`; never deploy the sample harness.

`START_HERE-THEMES-AND-FONTS-2026-12-05.md` is the latest installation guide. The new cumulative ZIP places the complete source at its root, includes the earlier font/width changes plus the new themes and dated evidence, and excludes dependencies, build output, Git metadata, caches and actual environment-secret files. The package receipt records CRC/integrity, retained baseline entries, size and SHA-256. Publication is separate and automatic publication remained disabled.
