# FacingFace — readable fonts and flexible width

**Latest website handoff: 5 December 2026.** This is the complete cumulative Option 2 website source, not a patch. It includes all 375 files / 400 entries from the 3 December complete redesign archive, with the typography and responsive-width amendments below. Earlier notes remain as history; this guide and `WEBSITE-READABILITY-TEST-NOTES-2026-12-05.md` describe the latest changes.

The live FacingFace site is unchanged. No Render deployment, database migration, native binary, TestFlight upload or Apple App Review action was performed. This ZIP is website code, not the separate Apple-readiness audit ZIP or an IPA.

## What is improved

FacingFace keeps its distinctive warm-neutral/deep-teal Option 2 identity, Manrope headings, Inter body text, cards, themes and existing functionality. The supplied same-browser Facebook and X screenshots were readability references, not a design to copy. User reference screenshots were not reopened with file tools.

| Text | New normal-browser size |
| --- | --- |
| Plain post body | 16px minimum; medium/short posts retain 18px/24px emphasis |
| Post names and left shortcuts | 16px |
| Top primary navigation | 15px, without tiny tablet-label overrides |
| Account menu destinations | 16px; approximately 332px-wide responsive flyout |
| Metadata | 13px |
| Supporting actions and comment previews | 14px |
| Composer invitation | 18px desktop / 16px mobile |
| News headlines | 16px |
| Small section/story labels | 12px or greater |
| Mobile dock labels | 12px, whole words |

Sizes use rem where appropriate, so browser font preferences can enlarge text. Search and common editable fields are 16px at the standard browser font size. Plain post text has 1.6 line height. Long labels and names can wrap; menus are viewport-bounded and scrollable.

The home shell is now capped at 1664px rather than the previous 1408–1440px. Feed width is flexible, up to 880px rather than the former 700px. Sidebars use bounded flexible tracks. News still collapses below 1280px, and left shortcuts below 1024px; mobile discovery and the six-route dock remain. Secondary top destinations move into the existing account overflow at tighter widths instead of shrinking labels. At unusually large mobile text sizes, the dock can scroll horizontally; all six routes remain reachable. The wordmark may ellipsize rather than overlap header controls.

## Preserved behavior and configuration

Latest remains the default feed order; For You is deliberate. Public remains the composer default, with only Public and Private choices. Posting tools, themes, reactions, comments, saving/sharing, profiles, menus, security destinations, native free-edition restrictions, scroll-hide policy, direct-conversation navigation and Page/Public Group separation remain in place.

Runtime backend, schema, authentication implementation, package manifests/lockfiles, Vite, external PostgreSQL and Render configuration are byte-identical to the cumulative source baseline. No new production dependencies or migrations were introduced. Presentation hooks were added to existing JSX without replacing handlers.

## Preview and commands

Use the Manus Preview panel for the unpublished sample interface. For a local reproducible preview, run `npm ci`, then `node qa/preview.mjs`. This harness intercepts API requests, uses invented profiles/posts/news and process-memory interactions, and does not connect to production accounts or data. Do not deploy the harness or enter real credentials.

Existing production commands remain `npm run build` and `npm start`, with the existing Render environment. Source checks are `npm run check` and `npm test`. The latest sample QA is `python3 qa/readability_checks.py` with Python Playwright and system Chromium; these are not production dependencies.

Fresh screenshots and machine-readable results are in `qa/screenshots/readability-2026-12-05/` and `qa/results/readability-2026-12-05/`. The dated test notes explain verified results and remaining real-backend/native release gates.
