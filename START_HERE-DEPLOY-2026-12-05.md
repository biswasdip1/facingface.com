# FacingFace — deploy this complete website update

**Latest complete source handoff: 5 December 2026.** Use this one ZIP as the website update. It includes the earlier Option 2 redesign, readable fonts/flexible widths and themes, plus the landing theme correction, larger rectangular Little moments cards and full profile-header cover with photo adjustment. You do not need to install earlier ZIPs separately.

This guide supersedes earlier START_HERE and deployment notes for this handoff. Older notes and dated evidence remain as history. In particular, the older fixed-blue landing behavior and small side-panel profile cover are no longer current.

## Deploy to your existing GitHub/Render setup

1. **Download and extract the ZIP.** `package.json`, `render.yaml`, `client/` and `server/` are directly at the archive root; there is no extra enclosing folder.
2. **Update the same existing GitHub deployment repository.** Replace matching source files and include the new files/folders from the extracted archive, then commit/push using your usual process. Do not upload the ZIP itself as the website source. Do not copy old `node_modules` or compiled `dist` output.
3. **Keep the existing Render service, database, media disk and environment variables.** Preserve your database/media backup, `DATABASE_URL`, `JWT_SECRET`, chat encryption key if configured, SMTP, payment/webhook, TURN and push settings. Do not overwrite live values with `.env.example`, rotate secrets, detach `/var/data` or create a replacement database/service.
4. **Deploy the updated commit on the existing Render service.** Keep these existing settings:

| Render setting | Value |
| --- | --- |
| Build command | `npm ci && npm run build` |
| Start command | `node dist/_core/index.js` |
| Health check | `/api/health` |
| `NODE_ENV` | `production` |
| `RUN_DATABASE_MIGRATIONS_ON_STARTUP` | `false` |

The included `render.yaml`, npm lockfile, production runtime, PostgreSQL connection and media-storage configuration are unchanged. **These new interface amendments introduce no new schema or manual migration steps.** Keep the existing targeted startup compatibility checks; do not replay the full migration history or run a database reset/schema push for this update.

After Render reports the new commit live, check `https://www.facingface.com/api/health`, reload the website and sign in with your existing account. Confirm your existing profile, posts and messages are present. Try the six landing themes before sign-in, then check Little moments and Adjust photo on your profile. Existing remote-backed apps can be closed/reopened to load the updated website; no new native binary is included or claimed tested.

## What is included

- **Readable fonts and flexible layout:** earlier home/navigation typography and responsive widths remain included.
- **All six themes:** genuine White, improved midnight Dark Blue, FacingFace Red, Light Blue, Soft Beige and Light Dark.
- **Working landing theme selection:** all six choices visibly switch and persist. With no saved choice, visitors start Light Blue and members start White. A deliberate choice is retained rather than forcibly locking the landing page blue.
- **Larger Little moments:** portrait rectangular photo/video cards, 128×176 px on desktop and 112×156 px on mobile, readable names and a video indicator. Compact Messenger story uses remain unchanged.
- **Full profile-header photo background:** the cover spans the entire masthead, with readable themed identity, action and statistics surfaces. This is the profile header, not a wallpaper behind the entire profile feed.
- **Owner-only cover adjustment:** vertical dragging, accessible slider, Top/Centre/Bottom, explicit Save/Cancel and preview framing matched to the current header. Current-cover repositioning saves only its position; a new selected cover retains the existing upload/history path. View photo, avatar crop, profile editing, privacy and day/month birthday behavior are retained.

A saved vertical position is reused across screen sizes, but different header shapes can show different framing. Position-only Save updates the current cover position; activating an older history photo still restores that history entry's stored position.

## Checks and boundaries

**Dependency security note:** the unchanged production dependency audit reports 16 advisory findings, including 6 high-severity findings. Review/remediate relevant advisories before a live production rollout. This ZIP passed clean installation/build checks, but is not security-cleared. The full audit counts and output are recorded in the test notes/evidence; no unrequested force upgrades were applied.

Detailed evidence and limits are in `WEBSITE-DEPLOY-TEST-NOTES-2026-12-05.md`. This package is source for your existing deployment, not a database/media backup, an IPA/AAB or a store-submission package. Live sign-in, durable uploads/persistence and physical-device behavior still require your normal post-deployment check. No live deployment, account/database operation, TestFlight upload or Apple action was performed while preparing this ZIP.

Do **not** deploy `node qa/preview.mjs`: that is the separate invented-data QA harness, not the production start command. QA evidence is included for traceability, without dependencies, build output, Git metadata, caches or real credentials.
