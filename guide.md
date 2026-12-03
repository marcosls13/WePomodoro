# WePomodoro: integration status and remaining work

Updated on 2026-12-03. `main` is fully merged into `integration/back-front` and the branch is pushed. This guide keeps the current status, what is left, how to run the checks and the confirmed decision log.

## 1. Status

- **Merge.** `git merge-base --is-ancestor main HEAD` succeeds, `git diff --name-only --diff-filter=U` lists nothing, `git diff --check` is clean and generated Prisma files stay ignored.
- **Checks.** `make ci` passes: backend lint, formatting, build and 44 unit tests; frontend lint, formatting, build and 17 tests. The 15 database tests in `backend/test/auth.test.ts` pass too (`npm run test:db`, see section 3).
- **Done.** Backend and frontend tests updated; the timer shows `MM:SS`; the game-agnostic invitation and match lobby with rock paper scissors as its first game; reload keeps a match; OAuth-only accounts hide the password panels; account deletion is a confirmation popup; the avatar upload error is clear.
- **Not verified in a browser.** The lobby flow, the profile changes and the room-code card were checked with automated tests and throwaway socket scripts, not by hand.

## 2. Remaining work

| Area | What is left |
| --- | --- |
| Other minigames | Tic Tac Toe and Connect 4 (the menu already lists them, the screens are placeholders): write each game's rules with `defineGame`, register it in `backend/src/games/index.ts`, add its title in `frontend/src/lib/games.ts` and a component like `RockPaperScissors.tsx`. No socket code is needed; see section 6 of `backend/docs/backend.md`. Cookie Clicker is single-player and stays outside the lobby. Owned by your teammates. |
| Hand test | Two browser profiles (a normal and an incognito window) plus a third: invitation, accept, decline, expiry, a match with a score, reload mid-match, the room-code card, OAuth and password profiles, avatar errors. |
| More automated tests | The WebSocket handlers and the rest of the HTTP API have none. The older suites in git history before commit `f93e53b` can be mined. |
| README | The sections that need team facts (members and roles, project management, features and who built them, module points, contributions, AI usage) are still TODO. |
| Known limits | No way to cancel an invitation (it expires after 30 seconds); a match ends if a player is away for more than 15 seconds; a guest and an account in the same browser profile share storage in `authStore.ts` (guests live in `sessionStorage`, accounts in `localStorage`), so test with separate profiles; the planned HTTPS migration is a separate deployment task (same-origin Socket.IO supports it). |

## 3. Running the checks

```bash
make ci                          # backend and frontend: install, lint, format, build, unit tests
git diff --check
git diff --name-only --diff-filter=U
git check-ignore -v backend/src/generated/prisma/client.ts
```

The database tests need Docker and are not part of `make ci`:

```bash
cd backend
npm run test:db:up
npm run test:db
npm run test:db:down
```

Rebuild containers with synchronized dependencies when needed. The Makefile renews anonymous `node_modules` volumes on recreated containers and keeps the named PostgreSQL volume:

```bash
make
```

## 4. Confirmed decision log

This records the choices confirmed during the walkthroughs. They govern the integration. Keep this final section updated as further choices are confirmed.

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
| 19 | Implementation ownership | Superseded: the tests and the rock paper scissors lobby are done. Your teammates still own the other minigames (Tic Tac Toe, Connect 4, Cookie Clicker). |
| 20 | Guest name uniqueness | New guests cannot reuse a registered name or another active guest’s display name, ignoring case and surrounding whitespace. Expired or ended guest sessions release the name. The database check and insertion are one serializable transaction, so concurrent claims cannot both succeed. |
| 21 | 42 reservation failure policy | Keep the 42 API reservation check and its valid ten-minute cache. Uncached name verification fails with 503 when 42 is unavailable or unconfigured; never silently treat an unavailable lookup as an available name. Existing password/linked OAuth logins still work, and verified 42 OAuth identities can claim their own login. |
| 22 | Minigame challenges | Choosing a game lists the players in the room. A player challenges another, who gets an accept/decline popup wherever they are in the break view. Once invited, inviting or playing, a player cannot send or receive other invitations until it is answered, it expires (30 seconds) or the match ends. A decline or timeout shows the inviter a popup so they can challenge someone else. |
| 23 | Match lifetime | A match ends when a player leaves it or the room, or when the break ends. Rock paper scissors keeps playing rounds until someone leaves; each decisive round saves a win and a loss for registered players. The logic is game-agnostic so other games reuse it. |
| 24 | Reload during a match | A reload keeps the match for the same 15 seconds as the room. The server keeps the score and the round, and the page gets them back after reconnecting. The match ends if the player does not return. |
| 25 | Accounts without a password | OAuth-only accounts do not see the Change Password and Two-Factor panels. They can delete their account without a password. Accounts with a password type it in the delete confirmation popup. |
| 26 | Timer display | The timer shows `MM:SS` (a phase is at most 60 minutes) with fixed-width digits, and redraws exactly when the second changes so several tabs stay in step. |

The planned HTTPS migration remains a separate deployment task. Same-origin Socket.IO supports it; no certificates or reverse proxy have been deployed by this guide.
