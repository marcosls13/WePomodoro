# WePomodoro: remaining handoff and merge work

Updated on 2026-12-02. Your non-game code/config fixes from the review have been applied and their completed instructions removed. This guide retains the teammate handoff, outstanding runtime/merge checks and all confirmed decisions at the end.

Current verification: frontend build, lint and formatting pass; backend runtime-source lint and full formatting pass. Generated Prisma output is ignored. The CI cleanup removes the obsolete test:types step and deleted-suite job while retaining both Vitest jobs. Backend TypeScript still fails only in the teammate-owned old room/RPS tests (seven diagnostics). Both dependency lockfiles match the manifests. The merge is in progress with no unresolved conflict entries; no commit or push was made by this work.

Runtime startup is restored after renewing the stale frontend/backend dependency volumes. Through the actual Vite proxy, database-backed health returned 200, temporary guest sign-in returned 201, authenticated guest requests returned 200, a guest WebSocket connected, and Google/GitHub/42 OAuth start endpoints returned 302. The temporary guest was logged out and removed. These checks do not replace the remaining browser flows or full provider sign-in verification.

The applied username policy was verified with temporary local PostgreSQL fixtures: eight batches of eight simultaneous case/whitespace variants yielded one guest per name and 409 conflicts for the other claims. Ended/expired guest names could be reused. Simulated 42 failures or missing configuration returned 503 without creating a guest or account; retry recovery, existing OAuth login during an outage and verified 42 OAuth signup passed. A live request through Vite also returned 409 for a duplicate guest and for a real reserved 42 login. All temporary fixtures were cleaned up. No maintained test files or database schema were changed.

## 1. Teammate handoff: tests and minigames

Your teammate owns these remaining files; do not treat them as your implementation checklist:

| Area | Remaining work |
| --- | --- |
| Backend room tests | Update `backend/src/rooms/rooms.test.ts` for createRoom(settings, creatorKey), creator-only start, six-character codes, configurable durations, focus credit and chat history. These old signatures currently produce six TypeScript errors. |
| Multi-tab tests | Add `backend/src/rooms/participants.test.ts` for one room per account, single credit across overlapping tabs and correct final-tab departure. |
| Backend RPS tests | Update `backend/src/rps/rps.test.ts`: the pending-pick fixture must use identityKey instead of socketId. This mismatch currently produces one TypeScript error. |
| Frontend timer tests | Update `frontend/src/lib/timer.test.ts` to match the configurable timer and final hours/minutes/seconds format. |
| Minigame UI | Add `frontend/src/components/RockPaperScissors.tsx`, render it from GameView.tsx and add its GamesMenu.tsx entry. The current view/menu remain placeholders. Other games belong to the teammate too. |

The teammate’s auth coverage should also include case-insensitive guest collisions, simultaneous claims, expired-session name reuse, 42 lookup failures/missing credentials, recovery after a failed lookup, existing OAuth sign-in during a lookup outage and verified 42 OAuth signup. No repository test files were changed for this task.

The account-based server handlers, typed protocol, frontend RPS rules helper and acknowledgement-based useRps hook are already present. The teammate should reuse those contracts: break-only actions, trusted identities, no self-match, and a single recordMatch call that commits registered winner/loser totals before a successful result is broadcast. Draws and guest identities receive no saved totals.

The README already describes the intended final behavior; the teammate’s game UI is still pending. That feature should not be considered delivered merely because the documentation is in place.

## 2. Remaining shared verification and merge completion

### Verify room-code-card navigation in a browser

The new cleanup is applied in CreatePanel and passes frontend compilation/lint. Confirm the runtime behavior with the running app:

1. Create a room, remain on its code card, then navigate to Profile/Friends. Release that reservation; a waiting room must not remain indefinitely assigned to a creator who left the card.
2. Create another room and press Start studying. The delayed cleanup must let RoomPage take over, preserving membership and starting the shared timer.
3. Keep another room tab for the same creator connected and leave the card: the other tab must retain that identity’s membership.

No new automated tests were added and no minigame implementation was changed. Your teammate still owns those deliverables. Real browser/PostgreSQL checks for reload, history, live presence and persisted statistics remain shared validation work; compilation alone does not establish those runtime results.

### Resolve teammate blockers before the merge

The full backend build and CI remain blocked by old test signatures. After your teammate updates the tests and completes the minigame UI, run the shared checks:

```bash
make ci
git diff --check
git diff --name-only --diff-filter=U
```

These full checks must pass before treating the combined merge as ready. Backend runtime-source lint passing does not replace full build/test checks. Generated Prisma files should remain ignored:

```bash
git check-ignore -v backend/src/generated/prisma/client.ts
```

Rebuild containers with synchronized dependencies when needed. The Makefile now renews anonymous node_modules volumes on recreated containers, preserving the named PostgreSQL volume:

```bash
make
```

### Finish the existing merge

Once the shared blockers and verification are resolved:

```bash
git rev-parse --verify MERGE_HEAD
git diff --name-only --diff-filter=U
git add .github .gitignore Makefile README.md backend frontend guide.md
git diff --cached --stat
git diff --cached --check
git status
git commit -m "Merge main realtime rooms and RPS into integration UI"
git log -1 --format='%h %p %s'
git merge-base --is-ancestor fa8902fc1480c91d8573445848716c2607e1420d HEAD
```

The merge commit must have two parents and the ancestor check must exit 0. Review before publishing; no merge commit or push has been performed by this work.

## 3. Confirmed decision log

This records the choices confirmed during the walkthrough. They govern the integration currently being applied. Completed implementation steps have been removed from the guide; this log remains as the agreed reference. Keep this final section updated as further choices are confirmed.

| # | Decision | Agreed behavior |
| --- | --- | --- |
| 1 | Existing views and realtime integration | Keep your views, styling, authentication and Create workflow; adapt main’s WebSocket-based shared timer, chat and RPS underneath them. Use the same authenticated identity for HTTP and sockets. |
| 2 | Create, share, then start | Keep the duration inputs, code card, Copy code button and Start studying button. Generating a code does not start the timer. |
| 3 | Who starts | Only the creator starts the timer. Participants who join first wait. The server enforces this, and later joins/repeated starts do not reset the timer. |
| 4 | Room codes | Use main’s six uppercase characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, excluding I, O, 0 and 1. Accept lowercase input and display the canonical uppercase code. |
| 5 | Focus and break settings | Keep your editable focus/break inputs and the existing 25-minute/5-minute defaults. Every participant follows the creator’s chosen durations. |
| 6 | Last intentional departure | Delete a room immediately when its final participant intentionally leaves; its old code stops working. |
| 7 | Reload/reconnect | Preserve main’s original server start timestamp so the timer continues correctly. Allow 15 seconds to reconnect after the room becomes empty; delete it if nobody returns. Preserve a disconnected guest’s session for the same grace period. |
| 8 | Multiple tabs/devices | Allow multiple connections, including a separate Profile/Friends tab, and one study room per identity at a time. Multiple room tabs share the timer. Leaving/closing one tab does not remove other room tabs. Count study time once and prevent self-matches across tabs. |
| 9 | Chat history | Keep the room’s latest 100 messages in server memory. Restore them after reload or a late join and retain them across focus/break transitions. Delete history with the room or backend restart; do not store chat in PostgreSQL. |
| 10 | Game availability | Keep games inside the existing Games menu, during breaks only. Enforce that restriction on the server as well as in the UI. |
| 11 | Saved game results | On each decisive game finish, commit +1 win for the registered winner and +1 loss for the registered loser in one database transaction before broadcasting success. Use authenticated user IDs, update only the registered side against a guest, skip draws/guest totals, and do not duplicate writes across tabs. |
| 12 | Profile refresh | Fetch the saved statistics when Profile opens or the page is refreshed. An already-open Profile tab does not need live updates. Database writes still happen when the game finishes. |
| 13 | Study-time counting | Count only connected focus time for registered accounts, including background tabs. Exclude waiting before start, breaks, guests and intervals with no room connection, including the reconnect grace. Overlapping tabs count once. |
| 14 | Creator leaves before starting | If the creator’s final room connection disconnects before starting and does not rejoin within 15 seconds, close the waiting room and return remaining participants to Create. Rejoining within the grace cancels closure. Once started, a room can continue without its creator. |
| 15 | Friends refresh | Update online/offline and in-room status live while Friends is open. Refresh the authorized list after socket notifications and reconnect; retain the existing 10-second polling fallback. Aggregate all account connections. |
| 16 | Maximum focus duration | Each focus phase can last at most 60 minutes. Enforce the limit in the Study input and on the server. Keep the existing 25-minute default; total study time across cycles is not limited to one hour. |
| 17 | Maximum break duration | Each break phase can last at most 60 minutes too. Enforce the limit in the Break input and on the server. Keep the existing 5-minute default. |
| 18 | Chat message length | Limit each chat message to 500 characters, enforced by the chat input and server validation. Keep the separate 100-message history limit per room. |
| 19 | Implementation ownership | Your teammate implements/updates the tests and completes the minigames. Your remaining scope is non-game integration fixes, ignore/build/CI housekeeping and coordination of merge readiness. Existing test failures remain shared merge blockers until your teammate fixes them. |
| 20 | Guest name uniqueness | New guests cannot reuse a registered name or another active guest’s display name, ignoring case and surrounding whitespace. Expired or ended guest sessions release the name. The database check and insertion are one serializable transaction, so concurrent claims cannot both succeed. |
| 21 | 42 reservation failure policy | Keep the 42 API reservation check and its valid ten-minute cache. Uncached name verification fails with 503 when 42 is unavailable or unconfigured; never silently treat an unavailable lookup as an available name. Existing password/linked OAuth logins still work, and verified 42 OAuth identities can claim their own login. |

### Review status

All choices raised during this walkthrough are now confirmed and recorded above. Your non-game code/config fixes and the approved guest-name/42-reservation changes are applied. Teammate-owned tests/minigames, shared runtime verification and merge completion remain.

The planned HTTPS migration remains a separate deployment task. Same-origin Socket.IO supports it; no certificates or reverse proxy have been deployed by this guide.
