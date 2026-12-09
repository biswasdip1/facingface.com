# FacingFace website Dance & Live: test notes

The complete website source now contains D&L, including the recording/upload editor, rendered export, reviewed publication, original music and ten-minute group Live. The final workspace passed TypeScript and the frontend/backend production build. The full regression suite passed 1,086 tests with zero failures. Eighteen environment-dependent tests were skipped.

The fresh extracted 446-file candidate also passed `npm ci`, `npm run check`, the same full regression suite and `npm run build`. No application secrets were inherited. All eight source/built MP3 hashes matched the catalog, and the built route manifest contained `/dance-live`. Clean verification completed on 9 December 2026 at 02:11 UTC.

Use `START_HERE-WEBSITE-DANCE-AND-LIVE-2026-12-09.md` for installation and administrator review. It supersedes the earlier guide's statement that D&L was not installed. This update has not been deployed, and Apple/Android release workflows were not changed.

## Recording, effects and music

Actual editor hook fixtures cover camera acquisition, cancellation, finish, unmount and page-hide cleanup. They cover permission results arriving after cancellation, stale metadata/file reads, late export responses and preview invalidation when an edit or publication setting changes. Actual page/component fixtures cover the Watch/Create/Live sections, lazy studio loading and pending submissions after Publish.

The bundled FFmpeg executed all eleven real processing fixtures. They verify decoded duration, the 31-second final boundary and a shorter decoded source than the requested recording duration. Pixel-derived checks cover mirror, monochrome, warm and vivid effects. Exports use H.264/AAC MP4, reduced video dimensions and a result-derived thumbnail. Audio fixtures cover original/music mixing, muting and silent input. Corrupt input, invalid trim/effect/music options, oversized sources, concurrency limits and timeout cleanup are also covered.

Five Nepali and three English original MP3s are included in the website. Each source hash matches the final supplied music asset and catalog. Intermediate masters and transcripts are excluded. Generated singing can differ from the lyric briefs; native-speaker pronunciation and exclusive copyright were not established. Administrators should review the actual submitted audio.

## Publication, privacy and deletion

Injected API/database fixtures cover authentication, owner-only drafts, mandatory pending review and no Feed post before approval. Approval requires protected video-opening evidence and the administrator's explicit video/audio/caption review confirmation. Approval and the optional same-media, same-audience Feed post are transactional and idempotent. Rollback, repeat approvals, reports, rejection and deletion are covered.

Loopback media HTTP fixtures cover guest denial, owner preview, signed-in public clips and accepted-friend private clips. Both block directions, deleted or suspended owners and administrator review access are checked. Responses use authenticated private media, no-store caching, bounded byte ranges and HEAD. Private exports stay outside the public media tree; raw input files are cleaned up.

The read-only integration review found an account-deletion race. The correction makes draft insertion and publication lock/recheck active user rows inside their transactions, using the existing account-deletion serialization boundary. Thirteen new concurrency fixtures passed three repeated targeted runs and the final full suite. These are injected transactional fixtures, not a live PostgreSQL concurrency experiment. Account-purge checks cover retryable private-file cleanup and D&L data removal.

## Group Live and access revocation

Persisted D&L policy enforces a ten-minute deadline from creation. Ordinary Live retains its existing five-minute policy. Fixtures cover server expiry, client countdowns, legacy list/get filtering, chat limits, reports, host controls and the administrator report/end queue. D&L supports one host with viewers and text chat; it does not add co-host cameras, automatic recording or replay publication.

The read-only review also found stale signaling membership after access changes. Both signaling peers now receive fresh authorization checks. Revoked viewers are detached, notified and removed from the host's peer connections. Periodic reconciliation handles policy changes; block/friend-removal mutations request immediate reconciliation. Account deletion also removes a deleted viewer from other hosts' rooms. Forty-four new revocation fixtures and the earlier forty-six Live fixtures passed targeted verification and the full suite. Ordinary Live does not inherit the new D&L relay policy checks.

Live video and voice can still contain violations before a host or administrator responds. Rules, text filtering, reports and end controls reduce this risk. Administrator opening evidence proves media delivery, not that a human watched every frame or heard every word. All submitted dances therefore require deliberate human video/audio/caption review before publication.

## Cumulative preservation and package verification

The starting archive is `FacingFace-Website-Complete-Slim-Copy-URL-Article-Previews-2026-12-09.zip`. Every one of its 401 files must remain in the new ZIP. The strict packager permits only the scoped integration changes and new D&L source/assets/tests/documents. The Feed, Profile, Page, Public Group, Reels, composer, landing, central schema, dependency lockfile, Render configuration, existing moderation and Page article-preview implementation remain byte-identical where protected by the package rules.

Exact-region normalization retains all earlier regression hashes rather than replacing their expected baselines. The original 855-test suite remains part of the final passing suite. The final formatting-only test correction allows whitespace and JSX parentheses around the Create/Live conditional mounts; it does not change runtime code or the earlier preservation contracts. `git diff --check` passed.

Synthetic HTTP checks returned 200 for the D&L route, JSON route manifest, music catalog and an original MP3. These checks use isolated fixtures, not the production service. The final package manifest records the fresh extracted candidate's clean-install, TypeScript, full regression, build, route and source/built music hash results. A separate final ZIP integrity check enforces source at the root, safe paths, unique entries, retained baseline files and exact verified non-document hashes.

## Production checks still needed

No real production database, account, media storage or external moderation provider was used. Physical camera/microphone permission flows, Safari/iOS/Android playback and two-device Live networking were not exercised. Test recording/export/audio, private friendship/block access, administrator approval, optional Feed sharing and a two-device Live session on staging or the deployed website before inviting members.

Keep the existing PostgreSQL service and persistent disk. D&L creates only its new additive tables during normal startup. Private exports must remain outside public static storage. Live signaling is process-local, so use one running website process/instance for this first release; TURN relay availability on production networks remains a deployment check. Existing dependency advisories were not addressed by this feature update.
