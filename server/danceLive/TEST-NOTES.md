# Dance clip backend verification

The isolated backend lives in `server/danceLive/`, shared DTO/constants/text rules in `shared/danceLive.ts`, and tests in `server/dance-live-backend*.test.ts`. Existing router/startup/account-purge files are integrated by the parent task, not edited by this backend implementation.

Final verification passed: **59 tests across four backend test files, zero failures or skips**, including all 11 real ffmpeg cases. The integrated `npm run check` also passed. No real database or remote provider calls were made.

## Verified behavior

Real bundled ffmpeg fixtures verify decoded input/output duration, genuine encoded mirror/mono/warm/vivid effects, width reduction to 720, H.264/AAC browser-friendly MP4, result-derived thumbnail, silent-source handling, original/music volume muting and music mixing from the supplied local original track. A real 31-second export remains below the hard boundary. A camera wall-time request of 31 seconds with only 30.5 decoded seconds clamps safely and reports actual output duration. Invalid/corrupt inputs, source duration over 120 seconds, input size/base64 errors, invalid trim starts, nonfinite parameters, unknown effects/music, concurrency saturation and processor timeout are covered. Successful and failed renders remove temporary raw sources.

Injected tRPC/database fixtures verify authentication, owner-only drafts/submission, deterministic caption rejection, mandatory pending review, zero Feed posts before approval, required protected video-opening evidence, transactional approval rollback, concurrent approval idempotence and one same-media/same-audience Feed post. Private approved clips require accepted friendship and both block checks. Durable reports can describe nudity/sexual violations, appear in admin queue and resolve on review. Rejection flags the associated Feed post and denies member access; a rejected clip cannot be accidentally reapproved.

Loopback HTTP fixtures verify guest denial, owner preview, signed-in public access, accepted-friend private access, block/deleted/suspended-owner denial, protected admin media access, private/no-store caching, safe single byte ranges, HEAD, malformed-range rejection and no raw-source alias. Private disk media and additive rows are purged idempotently through the new account-purge helper. These HTTP tests use injected local authentication and in-memory database fixtures, never a real account or remote API.

Schema tests inject a database and inspect the generated DDL. Startup creates only three new D&L tables and their indexes in one advisory-locked, timeout-bounded transaction. It does not alter existing user/post tables or the central migration journal. Missing database and incompatible D&L columns fail readiness. No live PostgreSQL instance is contacted.

## Limits and deployment

Administrator delivery evidence records that the protected exported video was opened. It cannot prove that a person watched the whole video or heard the audio; the UI must require explicit video/audio review. No AI moderation service is called. Render concurrency is capped at two per Node process; each ffmpeg operation has a finite timeout. In production, private storage must use the existing persistent disk outside its public media tree. `DANCE_LIVE_STORAGE_PATH` and optional `DANCE_LIVE_MUSIC_PATH` are supported; local built music assets are a fallback, not a network source. No deployment, provider operation, real database mutation or Git commit is performed.

The real ffmpeg suite skips only when the bundled executable path is unavailable. In this workspace it was present and all real-transform cases executed. Final command output is recorded by the parent task; targeted checks are `npx vitest run server/dance-live-backend*.test.ts` and `npm run check`.
