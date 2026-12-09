# D&L group Live integration

Mount `danceLiveLiveRouter` from `server/danceLiveLive.ts` as `danceLiveLive` in the application router. Call `ensureDanceLiveLiveSchema(db)` after the existing database connection/schema initialization and before serving requests. Passing the database avoids recursive `getDb()` initialization. The helper creates only `dl_live_sessions`, `dl_live_chat` and `dl_live_reports` plus their indexes; it does not change the existing schema or migrations.

## Existing database cleanup

Import `getDanceLivePolicy`, `danceLiveDurationSql` and `danceLiveExpirySql` from the service. In `getLiveStream`, calculate `liveStreamDeadline(stream.startedAt, (await getDanceLivePolicy(streamId))?.durationMs)` rather than the default deadline. In **both** the stale-row UPDATE and active-row SELECT in `getActiveLiveStreams`, replace the five-minute start cutoff with `danceLiveExpirySql(liveStreams.startedAt, liveStreams.id) <= now()` for expired rows, and `> now()` for active rows. Use `sql` interpolation and `new Date()` or `sql\`now()\`` consistently. These policy SQL helpers require the new metadata table to exist first. Do not retain an additional five-minute predicate: it would end D&L sessions at minute five after a restart.

## Existing Live router privacy

`canAccessDanceLiveStream(streamId, ctx.user?.id)` returns true for streams without D&L metadata, preserving ordinary Live access. It requires a signed-in user for D&L. Private sessions require owner/accepted friendship, no blocks in either direction, and an active, non-deleted, non-suspended owner. Call it before returning any `live.get` data and filter `live.listActive` through it before host enrichment. Return null/omit inaccessible sessions. For authorized D&L results, use `getDanceLivePolicy(streamId)?.durationMs` in `liveStreamDeadline` and expose that duration; ordinary Live defaults remain 300000. Keep the legacy create/end APIs unchanged. The signaling module performs the same persisted-policy check before joining.

## Client hooks

`GroupLive` is a default-export component at `client/src/components/danceLive/GroupLive.tsx`; it is self-contained and accepts no required props. It uses `trpc.danceLiveLive` after the parent mounts that router. The saved audience is account-scoped local storage at `facingface:dl:audience:${user.id}`, defaults to Public, and updates only on explicit selection. There is no `userSettings.get` endpoint in this checkout and no missing-endpoint adapter. Both recording and group Live use this key per the parent's integration decision.

The host and viewer components accept optional `durationMs`, defaulting to 300000, with D&L passing 600000. Socket ready/join payloads include persisted `durationMs`; clients accept only 300000/600000 and bound the server remaining time to that scope, so Feed.tsx needs no change. There is no recording, replay, co-host, second RTC chat socket or automatic Feed publication.

## Verification boundaries

Tests must use mocked database/access fixtures and synthetic socket peers. No live database, account, browser or remote API operations are authorized. Final test results and any remaining integration limits will be appended here.

## Reports and account deletion

The additional protected `reports()` endpoint is administrator/super-administrator only. It returns the latest 100 report records with stream ID/title/audience/status, host name, report reason and timestamp. GroupLive renders an administrator report queue in the Live tab with explicit reason/confirmation before `moderateEnd`. This metadata is a moderation path, not permission to join a private room's video or chat. Ordinary list/get/chat/signaling still require the normal audience and both-way block rules. Signed-in viewers are also checked for deleted/suspended status, not merely the presence of an authentication session.

`purgeDanceLiveLiveAccount(userId)` ends owned realtime sessions first, then strictly persists the ended status and transactionally deletes authored chat/reports in other sessions and owned D&L metadata (cascading room chat/reports). Moderator identity references are nulled in surviving records. Failures propagate to the parent worker for retry; repeated calls are safe. The existing live_streams history remains for the parent's normal account purge policy.

## Completed verification

`npx vitest run server/dance-live-live-*.test.ts` passes all **46** tests in three files: 11 synthetic socket/deadline fixtures, 30 mocked policy/router/chat/schema/purge fixtures, and five rendered/source client fixtures. `npm run check` passes after the parent mounts the routers. Owned legacy-file `git diff --check` passes. The parent separately reported that all 855 baseline tests passed during its first full-suite run; its only then-failing DDL-count assertion is now corrected and passing. The additive schema intentionally executes six statements: three tables and three indexes.

The tests cover five-minute legacy defaults, recognized five/ten-minute scopes only, deadlines that repeated registration cannot extend, ten-minute restart recovery, thirty-second warning, unauthorized/private socket denial, owner/viewer inactivity and suspension, blocks in both directions, accepted friendship, atomic stream/metadata creation before timer registration, quota/rules/title rejection, chat length/profanity/rate/expiry/access/tombstones, host/admin controls, private report metadata separation, and retry-safe account cleanup.

No real database, browser, account, remote API, camera/network peer or live deployment was used. Real PostgreSQL execution and cross-network RTC/TURN performance remain deployment checks. RTC uses the existing host-to-viewer peer model, so host bandwidth limits large viewer groups. The deterministic English/Nepali word filter is not an exhaustive language classifier; live video/voice safety relies on reports and host/administrator ending, as the UI explains. There is no auto-recording, replay, co-host camera, automatic Feed publication or second realtime chat socket.
