# Public Preview Report-Schema Fix (26 November 2026)

## Confirmed production cause

After the earlier poster fix (commit `31c82e1`) was deployed, the landing page's "Happening on FacingFace" column still showed "Public previews are temporarily unavailable". Render logs still showed `[LandingPreview] Public preview unavailable (database code: 42703)`. SQLSTATE 42703 means "undefined column".

The owner ran a read-only check in Render Shell. It showed that `posts` and `users` contain every column the preview needs, but the live `content_reports` table has these columns:

`id, reporterId, contentType, contentId, reason, description, status, createdAt`

The table has no `targetType` or `targetId`. The preview's moderation check referenced `content_reports."targetType"` and `"targetId"` directly, so PostgreSQL rejected the entire query and the right column never received any posts to scroll.

## The narrow correction (server/landingPreview.ts only)

The open-report check now reads each report row as JSON and works with both layouts:

- type: `COALESCE(targetType, contentType)`
- target id: `COALESCE(targetId, contentId)`, compared as text
- status: anything other than `dismissed` counts as open, including null or unknown values

Fail-closed safeguards:

- Any post with an open post report is hidden. Comment reports that share the same id do not hide posts.
- If an open report's type or target cannot be resolved, all previews are hidden instead of being treated as unreported.
- If the `content_reports` table is missing, the request still fails (`42P01`). It never falls back to an unfiltered feed.

Nothing else changed in the query: the Public-only audience, Page/group exclusion, flagged, scheduled, reshared, deleted, suspended, deletion-scheduled and future-post filters, the 12-post limit, and the minimal returned fields. There are no schema changes, migrations, new dependencies or environment variables. The frontend, the scrolling component and all other features are byte-identical to the previous package.

## Tests

- `server/nov26-landingPreviewDatabase.test.ts` (real local PostgreSQL, loopback-only fixture, never `DATABASE_URL`): 7 tests. Three are new. They cover the exact production layout (pending post reports hide the post, dismissed reports allow it, null status hides it, comment reports do not hide posts), unresolved targets failing closed, and a table with neither layout failing closed.
- `server/nov26-landingRefinement.test.ts`: static SQL assertions were updated to require the schema-tolerant form and to forbid direct physical report-column references.
- Full suite: 483 passed, 11 skipped. TypeScript and the production build passed. Built-frontend browser regressions for landing, scrolling, sign-in gating, the 13+ declaration and edge cases passed.

## After deploying

Push to GitHub and let Render deploy. A manual migration and an app rebuild are not needed. Then open www.facingface.com while signed out. The right column should list public posts and scroll upward. Render logs should no longer show `database code: 42703`. If a different code appears, send it so it can be diagnosed.
