# Integrate main into integration/back-front

Follow these steps manually to merge main’s realtime rooms and RPS into your existing UI. The integration has not been applied.

Starting point: `integration/back-front` at `f93e53b`. Reviewed main: `fa8902fc1480c91d8573445848716c2607e1420d`. The existing local `feature/user-management` branch is your pre-integration failsafe.

This guide contains only the integration steps, complete final contents for files to add or change, and the checks to run afterward. Existing authentication, profile and other completed work are omitted.

## 1. Integration contract

The confirmed walkthrough choices are marked below and collected in the decision log at the end. The complete file blocks describe the proposed implementation of those choices; application code has not been changed.

| Area | Result after following this guide |
| --- | --- |
| Existing accounts and UI | Keep your authentication, profile, friends, admin, routes, database, fonts and room layout. |
| Creation screen — confirmed | Keep the current workflow: choose durations, create the room, show the code card with Copy code and Start studying. Creating the code does not start the timer. |
| Room creation — recommended | Authenticated `room:create` socket event; no `/api/rooms` HTTP router. Creation joins the creator immediately, so rooms cannot be abandoned without a connection lifecycle. |
| Codes — confirmed | Main’s format: six uppercase characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no I, O, 0 or 1). Accept lowercase input and trim surrounding whitespace; display and share the canonical uppercase code. |
| Settings — confirmed | Keep the creator’s editable focus and break inputs in CreatePanel, with the existing defaults of 25 minutes focus and 5 minutes break. Store the chosen durations on the server and send the same settings to every participant. |
| Focus maximum — confirmed | Cap each study/focus phase at 60 minutes (3600 seconds). The Study input stops at 60 minutes and the server rejects longer focus durations. Keep the existing 25-minute default. This is a per-phase limit, not a cap on total study time or accumulated statistics. |
| Break maximum — confirmed | Cap each break phase at 60 minutes (3600 seconds), enforced by the Break input and server validation. Keep the existing 5-minute default. Both editable phase durations now range from 1 to 60 minutes. |
| Starting — confirmed | Only the creator’s Start studying button starts the shared timer. Anyone joining beforehand waits. The server enforces the creator identity, and starting again cannot reset the timer. The creator has this initial-start permission only; other ownership/moderation powers are not introduced. |
| Waiting-room abandonment — confirmed | If the creator’s final room connection disconnects before Start studying, allow 15 seconds to rejoin that room. If the creator does not return, close the waiting room, notify all remaining room connections and return those participants to Create. Another connected room tab belonging to the creator prevents abandonment. An explicit creator Leave before starting closes the waiting room immediately. Once started, the room continues without its creator while other participants remain. |
| Timer and reload — confirmed | Preserve main’s server-based timer: rejoining after a reload receives the original `startedAt` and current `serverNow`, so the timer continues without resetting. Use the creator’s room-specific settings. The browser derives the phase and remaining time; its clock-offset estimate does not compensate for network latency. |
| Empty-room deletion — confirmed | Delete a room immediately when its last participant intentionally leaves. Its code stops working; creating another room produces a new code. Accidental disconnects and reloads are governed by the separate grace-period decision below. |
| Leave — proposed details | Explicit Leave and navigation away remove the current tab’s room membership. Save the identity’s focus-only time when its final room connection leaves. Other tabs outside a room do not accumulate study time. Leaving keeps a guest signed in so the existing return-to-Create flow works. |
| Disconnect — confirmed | Remove the disconnected tab’s room membership; save focus time only if no other room connection remains for that identity. Then retain an empty room for 15 seconds to allow reload/reconnect. Keep a disconnected guest’s identity for the same 15 seconds so guest reloads can also recover. Rejoining before the deadline cancels cleanup and preserves the original timer. If nobody rejoins, delete the room and inactive guest when their grace expires. Explicit last-person Leave still deletes the room immediately. |
| Multiple tabs — confirmed | Allow multiple tabs/devices per account and one study room per identity at a time. Profile/Friends tabs do not interrupt studying. Multiple room tabs share the timer. Leaving/closing one tab affects only that tab; membership continues while another room tab remains. Reject joining or creating a different room until all of the identity’s room connections leave. Count study time once per identity and never pair that identity against itself in RPS. |
| Study statistics — confirmed | Count server-calculated focus time once per registered account while at least one of its room tabs remains connected, including background tabs. One continuous visit runs from the first room tab joining until the final room tab leaves. Overlapping tabs never multiply credit. Exclude waiting-before-start time, breaks, guests and intervals with no room connection, including the reconnect grace period. Round down on each completed identity visit and split credit into calls of at most 86400 seconds. |
| Chat history — confirmed | Keep the latest 100 messages in server memory for each room, with the existing bubble styling and trusted sender names. Joining/reloading receives that history; switching from focus back to break retains it. Delete the history with the room or on backend restart; no chat data is stored in PostgreSQL. Limit each message to 500 characters, enforced by the input and server. |
| Games — confirmed | Games are available only during breaks. Keep RPS inside the existing Games menu and retain the other games as existing placeholders. Hide games during focus, and reject game actions on the server while waiting for the start or during focus. Use authenticated identity names for accounts and guests, prevent self-matches across tabs, and clear stale pending picks when a new break cycle starts. |
| Match statistics — confirmed | At the end of each decisive game, the server identifies the winner and loser from their authenticated identities and awaits one `recordMatch(ctx, winnerUserId, loserUserId)` call. In one database transaction, increment the registered winner’s `UserStat.wins` by 1 and the registered loser’s `UserStat.losses` by 1, creating missing statistics rows as needed. Pass `null` for a guest and update only the registered side of a mixed match. Draws do not change saved totals. Multiple tabs must not multiply these writes. Commit the statistics before emitting the successful game result. |
| Profile statistics refresh — confirmed | Fetch the saved totals from `GET /api/users/me/stats` when Profile opens or the page is refreshed. An already-open Profile tab does not need live updates. Database writes still occur when the game finishes, before its successful result is broadcast. Keep the existing ActivityBoard fetch-on-mount behavior. |
| Friends presence — confirmed | While Friends is open, update online/offline and in-room status live when the server detects a connection or room-membership change. Notify accepted friends with `friends:refresh`; each recipient refetches the existing authorized `/api/friends` list. Refresh on socket reconnect too. Keep the existing 10-second poll as a fallback for list changes and missed events. Presence aggregates all account connections, so closing one tab does not show Offline while another is connected. |
| Presence / ejection — proposed implementation details | Set `ctx.realtime` on the same Context instance used by `createApp`. Revalidate sessions on each action and every ten seconds while idle. Admin deletion ejects every connection for the deleted identity through the existing hooks. |
| Tests | Keep Vitest unit tests. Remove obsolete scripts and CI references to the deleted Node test suite. Unit tests do not replace the deleted database/API integration coverage. |
| Deployment | One backend process and in-memory state. Restarting it loses rooms/chat/pending games. |

Main already restores the timer correctly after reload by keeping the room’s original start timestamp on the server and sending it again on join. It currently never deletes rooms (cleanup is a TODO). The confirmed 15-second disconnect grace period concerns only how long to retain a room when its last connection disappears; it does not replace timer synchronization. With another participant still connected, a reload never empties the room and this cleanup delay does not apply. Explicit last-person Leave still deletes immediately, as confirmed above.

Main's old hooks, HTTP room router and unauthenticated handlers are replaced by the implementations below. The RPS pure helper and scoring helper, together with their tests, are retained from main. Do not mix the old event signatures with these new acknowledgement-based signatures.

### Transport recommendation and future HTTPS

Use authenticated Socket.IO events for room creation, joining, starting, timer updates, chat and games. Keep the existing HTTP API for accounts, profiles, friends and administration. This keeps room operations on the connection that already tracks participants; it does not change the confirmed code-card workflow.

HTTPS is compatible with either room-creation approach. Keep the browser client on the same origin (`io({ autoConnect: false })`) without a hardcoded `http://` backend URL. For local development, keep the current HTTP server and Vite proxy. Later, put a TLS reverse proxy in front of the app, serve the public site over HTTPS, and proxy both `/api` and `/socket.io` to the backend with WebSocket upgrades enabled. The browser then uses secure HTTPS/WSS while the backend can keep HTTP on its private container network. Update the public frontend/OAuth URLs, allowed origins and actual trusted-proxy count as part of that deployment.

See the official [Socket.IO client initialization](https://socket.io/docs/v4/client-initialization/) and [reverse-proxy configuration](https://socket.io/docs/v4/reverse-proxy/) documentation. HTTPS deployment configuration is a later task; this guide does not deploy a proxy or certificates.

## 2. Start the merge and resolve its shape

**Everything from this section onward is for you to run later.** Run commands from the repository root unless a different directory is shown.

First commit this guide, so the merge starts with a clean tree:

```bash
git branch --show-current
git add guide.md
git commit -m "Document main integration plan"
git status --short
git fetch origin
git rev-parse origin/main
```

Expected branch: `integration/back-front`; expected clean status; expected main SHA: `fa8902fc1480c91d8573445848716c2607e1420d`. If main has changed, compare that additional diff before applying a plan pinned to this revision.

Start the merge of the reviewed main revision:

```bash
git merge --no-ff --no-commit fa8902fc1480c91d8573445848716c2607e1420d
```

A conflict exit is expected. There are 18 conflicting paths for the reviewed revisions: `.github/workflows/ci.yml`, `.gitignore`, `Makefile`, `README.md`, `backend/Dockerfile`, `backend/package.json`, `backend/package-lock.json`, `backend/src/index.ts`, `backend/src/example/users/users.ts`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/App.tsx`, `frontend/src/components/Chat.tsx`, `frontend/src/components/Timer.tsx`, `frontend/src/pages/About.tsx`, `frontend/src/pages/Home.tsx`, `frontend/src/pages/Room.tsx`, and `frontend/vite.config.ts`.

Restore your committed side for the overlapping files as a starting point. Several of these will then be replaced with complete final files below. The explicit source avoids accidentally using the wrong side of an add/add conflict:

```bash
git restore --source=f93e53b --staged --worktree -- \
  .github/workflows/ci.yml .gitignore Makefile README.md \
  backend/Dockerfile backend/package.json backend/package-lock.json \
  backend/src/index.ts \
  frontend/package.json frontend/package-lock.json frontend/src/App.tsx \
  frontend/src/components/Chat.tsx frontend/src/components/Timer.tsx \
  frontend/src/pages/Home.tsx frontend/src/pages/Room.tsx frontend/vite.config.ts
```

Keep the two deleted files deleted, and remove incoming implementations superseded by this guide:

```bash
git rm -f --ignore-unmatch -- \
  backend/src/example/users/users.ts frontend/src/pages/About.tsx \
  backend/src/rooms/roomsRouter.ts \
  backend/src/sockets/chat.ts backend/src/sockets/room.ts backend/src/sockets/rps.ts \
  frontend/src/hooks/useRoomSocket.ts frontend/src/lib/playerName.ts \
  frontend/src/pages/JoinRoom.tsx frontend/src/pages/RockPaperScissors.tsx
```

`git diff --name-only --diff-filter=U` must now print nothing. Do not commit the merge yet. Work through sections 3–8, replacing each listed file with its full block. Keep all other files from your branch; the only additional main file retained outside the socket/RPS work is `.github/pull_request_template.md` (included below).

There is no need to change `backend/src/app.ts`, the API router, authentication services, database schema/migrations, `docker-compose.yml`, `authStore.ts`, `api.ts`, `Profile.tsx`, `Games.tsx` or `TimeConfig.tsx`. Their existing implementations are used as they stand. The old `backend/test/` folder stays deleted.

## 3. Dependency manifests

The backend already has Socket.IO and Vitest in your new commit. Remove scripts that point into the deleted test folder. `vitest run src` selects source tests so a previous `tsc` build cannot cause emitted `dist/*.test.js` files to run a second time.

The frontend needs `socket.io-client`, rather than the server package, and Vitest belongs in devDependencies. Both lockfiles must be regenerated **after** these exact manifests are in place (section 9); never paste or hand-merge lockfile conflict markers.

### `backend/package.json`

Keep your Prisma/auth/mail scripts and dependencies.

Complete final file:

```json
{
  "name": "backend",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "lint": "eslint .",
    "lint:fix": "eslint . --fix",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "db:generate": "prisma generate --config prisma7.config.ts",
    "db:validate": "prisma validate --config prisma7.config.ts",
    "db:migrate": "prisma migrate dev --config prisma7.config.ts",
    "db:deploy": "prisma migrate deploy --config prisma7.config.ts",
    "predev": "npm run db:generate",
    "prebuild": "npm run db:generate",
    "test": "vitest run src",
    "pretest": "npm run db:generate",
    "start": "node dist/index.js",
    "users:role": "tsx src/users/role.ts"
  },
  "dependencies": {
    "@prisma/adapter-pg": "^7.10.0",
    "@prisma/client": "^7.10.0",
    "cors": "^2.8.6",
    "dotenv": "^18.0.5",
    "express": "^5.2.1",
    "express-rate-limit": "^8.7.1",
    "helmet": "^8.3.0",
    "nodemailer": "^10.0.15",
    "pg": "^8.23.1",
    "socket.io": "^4.8.4"
  },
  "devDependencies": {
    "@eslint/js": "^10.0.1",
    "@types/cors": "^2.8.19",
    "@types/express": "^5.0.6",
    "@types/node": "^26.6.3",
    "@types/nodemailer": "^8.0.2",
    "@types/pg": "^8.23.1",
    "eslint": "^10.11.0",
    "eslint-config-prettier": "^10.1.8",
    "prettier": "3.9.9",
    "prisma": "^7.10.0",
    "tsx": "^4.23.15",
    "typescript": "^6.0.3",
    "typescript-eslint": "^8.71.0",
    "vitest": "^5.1.2"
  },
  "allowScripts": {
    "prisma@7.10.0": true,
    "@prisma/engines@7.10.0": true,
    "esbuild@0.28.2": true
  }
}
```

### `frontend/package.json`

Preserve React, Motion, Tailwind and the existing tooling; add the browser client and test script.

Complete final file:

```json
{
  "name": "frontend",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "eslint .",
    "lint:fix": "eslint . --fix",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "preview": "vite preview",
    "test": "vitest run"
  },
  "dependencies": {
    "@tailwindcss/vite": "^4.3.3",
    "lucide-react": "^1.79.0",
    "motion": "^14.6.0",
    "react": "^19.2.8",
    "react-dom": "^19.2.8",
    "react-router": "^8.4.0",
    "tailwindcss": "^4.3.3",
    "zustand": "^5.0.15",
    "socket.io-client": "^4.8.4"
  },
  "devDependencies": {
    "@eslint/js": "^10.0.1",
    "@types/node": "^24.13.3",
    "@types/react": "^19.2.18",
    "@types/react-dom": "^19.2.7",
    "@vitejs/plugin-react": "^6.1.1",
    "eslint": "^10.10.0",
    "eslint-config-prettier": "^10.1.8",
    "eslint-plugin-react-dom": "^5.23.3",
    "eslint-plugin-react-hooks": "^7.1.1",
    "eslint-plugin-react-refresh": "^0.5.6",
    "eslint-plugin-react-x": "^5.23.3",
    "globals": "^17.12.0",
    "prettier": "3.9.9",
    "typescript": "~6.0.2",
    "typescript-eslint": "^8.69.0",
    "vite": "^8.3.0",
    "vitest": "^5.1.2"
  }
}
```

## 4. Backend rooms, authentication and socket lifecycle

Create directories as needed:

```bash
mkdir -p backend/src/rooms backend/src/rps backend/src/sockets
```

The room module has no database persistence. The handler module authenticates the existing Bearer session, derives all display names from the database, joins/leaves rooms, fills the realtime hooks, credits focus time, handles RPS results and returns a shutdown function. The entry point keeps your Express factory, SMTP/OAuth configuration, expiry worker and graceful shutdown. `io.close()` closes the attached HTTP server too.

`backend/src/rps/rps.ts` and its test below adapt main’s rules and pending-pick store: pending picks now identify the authenticated player rather than a socket, preventing the same account’s tabs from becoming opponents. Name parsing remains available for the existing helper tests, but socket messages accept only a choice; clients cannot choose their displayed identity.

### `backend/src/rooms/rooms.ts`

Settings, six-character uppercase codes with case-insensitive lookup, membership and focus-interval integration.

Complete final file:

```ts
import { randomInt } from "node:crypto";
import { ApiError, integer } from "../api/common.js";

export interface RoomSettings {
  focusSeconds: number;
  breakSeconds: number;
}
export interface RoomMessage {
  id: string;
  senderId: string;
  sender: string;
  text: string;
}
export interface Room {
  code: string;
  creatorKey: string;
  settings: RoomSettings;
  startedAt: number | null;
  members: Set<string>;
  messages: RoomMessage[];
}
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rooms = new Map<string, Room>();

export function createRoom(value: unknown, creatorKey: string): Room {
  const input = value as Partial<RoomSettings> | null;
  const settings = {
    focusSeconds: integer(input?.focusSeconds, "focusSeconds", 60, 3600),
    breakSeconds: integer(input?.breakSeconds, "breakSeconds", 60, 3600),
  };
  let code: string;
  do {
    code = Array.from(
      { length: 6 },
      () => alphabet[randomInt(alphabet.length)],
    ).join("");
  } while (rooms.has(code));
  const room: Room = {
    code,
    creatorKey,
    settings,
    startedAt: null,
    members: new Set(),
    messages: [],
  };
  rooms.set(code, room);
  return room;
}
export function getRoom(code: string): Room | undefined {
  return rooms.get(code.trim().toUpperCase());
}
export function deleteEmptyRoom(room: Room): void {
  if (room.members.size === 0 && rooms.get(room.code) === room)
    rooms.delete(room.code);
}
export function startRoom(room: Room, now: number, actorKey: string): void {
  if (actorKey !== room.creatorKey)
    throw new ApiError(403, "Only the creator can start this room");
  room.startedAt ??= now;
}
export function roomState(room: Room, now: number) {
  return {
    code: room.code,
    settings: room.settings,
    startedAt: room.startedAt,
    serverNow: now,
    messages: room.messages.slice(),
  };
}
// Keep only the latest 100 messages; history belongs to this in-memory room.
export function addChatMessage(room: Room, message: RoomMessage): void {
  room.messages = [...room.messages.slice(-99), message];
}
// Integrate only the focus portions of [from, to), including full cycles.
export function focusedSeconds(room: Room, from: number, to: number): number {
  if (room.startedAt === null) return 0;
  const { focusSeconds: focus, breakSeconds: rest } = room.settings;
  const cycle = focus + rest;
  const total = (at: number) => {
    const elapsed = Math.max(0, (at - (room.startedAt ?? at)) / 1000);
    return (
      Math.floor(elapsed / cycle) * focus + Math.min(elapsed % cycle, focus)
    );
  };
  return Math.max(0, total(to) - total(from));
}
```

### `backend/src/rooms/rooms.test.ts`

Retain main’s six-character code format and cover lowercase/whitespace lookup, configurable settings, creator-only start, focus credit and bounded room chat history.

Complete final file:

```ts
import { describe, expect, test } from "vitest";
import {
  addChatMessage,
  roomState,
  createRoom,
  deleteEmptyRoom,
  focusedSeconds,
  getRoom,
  startRoom,
} from "./rooms.js";
const settings = { focusSeconds: 60, breakSeconds: 60 };
describe("rooms", () => {
  test("validates settings and generates unique six-character uppercase codes", () => {
    const a = createRoom(settings, "creator");
    const b = createRoom(settings, "creator");
    expect(a.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(a.code).not.toBe(b.code);
    expect(getRoom(a.code)).toBe(a);
    expect(getRoom(a.code.toLowerCase())).toBe(a);
    expect(getRoom(` ${a.code.toLowerCase()} `)).toBe(a);
    expect(getRoom("IO01AB")).toBeUndefined();
    expect(getRoom(a.code + "A")).toBeUndefined();
    expect(() =>
      createRoom({ ...settings, focusSeconds: 0 }, "creator"),
    ).toThrow();
    const maxFocus = createRoom({ ...settings, focusSeconds: 3600 }, "creator");
    expect(maxFocus.settings.focusSeconds).toBe(3600);
    expect(() =>
      createRoom({ ...settings, focusSeconds: 3601 }, "creator"),
    ).toThrow();
    const maxBreak = createRoom({ ...settings, breakSeconds: 3600 }, "creator");
    expect(maxBreak.settings.breakSeconds).toBe(3600);
    expect(() =>
      createRoom({ ...settings, breakSeconds: 3601 }, "creator"),
    ).toThrow();
    deleteEmptyRoom(maxBreak);
    deleteEmptyRoom(maxFocus);
    deleteEmptyRoom(a);
    deleteEmptyRoom(b);
  });
  test("starts once and deletes only empty rooms", () => {
    const room = createRoom(settings, "creator");
    expect(() => {
      startRoom(room, 1000, "joiner");
    }).toThrow("Only the creator");
    expect(room.startedAt).toBeNull();
    startRoom(room, 1000, "creator");
    startRoom(room, 2000, "creator");
    expect(room.startedAt).toBe(1000);
    room.members.add("a");
    deleteEmptyRoom(room);
    expect(getRoom(room.code)).toBe(room);
    room.members.clear();
    deleteEmptyRoom(room);
    expect(getRoom(room.code)).toBeUndefined();
  });
  test("credits only focus, including partial joins and many cycles", () => {
    const room = createRoom(settings, "creator");
    expect(focusedSeconds(room, 0, 1000)).toBe(0);
    startRoom(room, 1000, "creator");
    expect(focusedSeconds(room, 0, 61000)).toBe(60);
    expect(focusedSeconds(room, 61000, 121000)).toBe(0);
    expect(focusedSeconds(room, 31000, 151000)).toBe(60);
    expect(focusedSeconds(room, 1000, 361000)).toBe(180);
    deleteEmptyRoom(room);
  });
  test("chat retains the latest 100 messages, isolates rooms and snapshots, and expires with the room", () => {
    const a = createRoom(settings, "u:1");
    const b = createRoom(settings, "u:2");
    expect(roomState(a, 0).messages).toEqual([]);
    for (let i = 0; i < 102; i++)
      addChatMessage(a, {
        id: String(i),
        senderId: "tab-a",
        sender: "user1",
        text: `message ${i}`,
      });
    const history = roomState(a, 0).messages;
    expect(history).toHaveLength(100);
    expect(history[0]?.id).toBe("2");
    expect(history.at(-1)?.id).toBe("101");
    expect(roomState(b, 0).messages).toEqual([]);
    history.length = 0;
    expect(a.messages).toHaveLength(100);
    deleteEmptyRoom(a);
    expect(getRoom(a.code)).toBeUndefined();
    const replacement = createRoom(settings, "u:1");
    expect(replacement.messages).toEqual([]);
    deleteEmptyRoom(b);
    deleteEmptyRoom(replacement);
  });
});
```

### `backend/src/rooms/participants.ts`

Track a continuous room visit per identity across all its sockets. Reject another room while that identity is still a participant, and compute focus credit only when its final room socket leaves.

Complete final file:

```ts
import { ApiError } from "../api/common.js";
import { focusedSeconds, type Room } from "./rooms.js";

interface Visit {
  room: Room;
  joinedAt: number;
  sockets: Set<string>;
}

// A visit belongs to an authenticated identity, not to an individual tab.
export class Participants {
  private readonly visits = new Map<string, Visit>();

  roomOf(identityKey: string): Room | undefined {
    return this.visits.get(identityKey)?.room;
  }

  join(identityKey: string, socketId: string, room: Room, now: number): void {
    const current = this.visits.get(identityKey);
    if (current && current.room !== room)
      throw new ApiError(
        409,
        `You are already in room ${current.room.code}. Leave it in your other tabs first.`,
      );
    const visit = current ?? {
      room,
      joinedAt: now,
      sockets: new Set<string>(),
    };
    visit.sockets.add(socketId);
    room.members.add(socketId);
    this.visits.set(identityKey, visit);
  }

  leave(identityKey: string, socketId: string, now: number) {
    const visit = this.visits.get(identityKey);
    if (!visit?.sockets.delete(socketId)) return null;
    visit.room.members.delete(socketId);
    if (visit.sockets.size > 0)
      return { room: visit.room, finished: false, seconds: 0 };
    this.visits.delete(identityKey);
    return {
      room: visit.room,
      finished: true,
      seconds: Math.floor(focusedSeconds(visit.room, visit.joinedAt, now)),
    };
  }
}
```

### `backend/src/rooms/participants.test.ts`

Check that overlapping tabs count once, another room is rejected, and different participants retain independent membership and credit.

Complete final file:

```ts
import { describe, expect, test } from "vitest";
import { Participants } from "./participants.js";
import { createRoom, deleteEmptyRoom, startRoom } from "./rooms.js";
const settings = { focusSeconds: 60, breakSeconds: 60 };

describe("identity membership across tabs", () => {
  test("overlapping tabs produce one focus credit when the final tab leaves", () => {
    const members = new Participants();
    const room = createRoom(settings, "u:1");
    startRoom(room, 1000, "u:1");
    members.join("u:1", "tab-a", room, 1000);
    members.join("u:1", "tab-b", room, 31000);
    expect(members.leave("u:1", "tab-a", 61000)?.seconds).toBe(0);
    expect(members.roomOf("u:1")).toBe(room);
    expect(room.members.size).toBe(1);
    const final = members.leave("u:1", "tab-b", 151000);
    expect(final?.finished).toBe(true);
    expect(final?.seconds).toBe(90);
    expect(members.roomOf("u:1")).toBeUndefined();
    expect(members.leave("u:1", "tab-b", 152000)).toBeNull();
    deleteEmptyRoom(room);
  });

  test("one identity cannot enter different rooms, but may move after leaving", () => {
    const members = new Participants();
    const a = createRoom(settings, "u:1");
    const b = createRoom(settings, "u:2");
    members.join("u:1", "tab-a", a, 0);
    expect(() => {
      members.join("u:1", "tab-b", b, 0);
    }).toThrow("already in room");
    expect(b.members.size).toBe(0);
    members.leave("u:1", "tab-a", 1000);
    members.join("u:1", "tab-b", b, 1000);
    expect(members.roomOf("u:1")).toBe(b);
    members.leave("u:1", "tab-b", 2000);
    deleteEmptyRoom(a);
    deleteEmptyRoom(b);
  });

  test("leaving one identity keeps other participants and their credit separate", () => {
    const members = new Participants();
    const room = createRoom(settings, "u:1");
    startRoom(room, 0, "u:1");
    members.join("u:1", "tab-a", room, 0);
    members.join("u:2", "tab-b", room, 10000);
    expect(members.leave("u:1", "tab-a", 30000)?.seconds).toBe(30);
    deleteEmptyRoom(room);
    expect(room.members.size).toBe(1);
    expect(members.leave("u:2", "tab-b", 60000)?.seconds).toBe(50);
    deleteEmptyRoom(room);
  });
});
```

### `backend/src/rps/rps.ts`

Keep main’s RPS rules and key each pending pick by identity rather than socket.

Complete final file:

```ts
export const CHOICES = ["rock", "paper", "scissors"] as const;
export const MAX_NAME_LENGTH = 20;

export type Choice = (typeof CHOICES)[number];
export type Outcome = "win" | "lose" | "draw";

export interface Pick {
  choice: Choice;
  name: string;
}

export interface PendingPick extends Pick {
  identityKey: string;
}

const BEATS: Record<Choice, Choice> = {
  rock: "scissors",
  paper: "rock",
  scissors: "paper",
};

// One waiting player per room; the next player to pick is their opponent.
const pendingPicks = new Map<string, PendingPick>();

export function isChoice(value: unknown): value is Choice {
  return CHOICES.includes(value as Choice);
}

export function parsePlayerName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return null;
  return name;
}

export function parsePick(value: unknown): Pick | null {
  if (typeof value !== "object" || value === null) return null;
  const { choice, name } = value as Record<string, unknown>;
  const playerName = parsePlayerName(name);
  if (!isChoice(choice) || playerName === null) return null;
  return { choice, name: playerName };
}

export function getOutcome(mine: Choice, theirs: Choice): Outcome {
  if (mine === theirs) return "draw";
  return BEATS[mine] === theirs ? "win" : "lose";
}

export function getPendingPick(code: string): PendingPick | undefined {
  return pendingPicks.get(code);
}

export function setPendingPick(code: string, pick: PendingPick): void {
  pendingPicks.set(code, pick);
}

export function clearPendingPick(code: string): void {
  pendingPicks.delete(code);
}
```

### `backend/src/rps/rps.test.ts`

Keep main’s RPS helper tests, adapting the pending-pick fixture to an identity key.

Complete final file:

```ts
import { expect, test, describe } from "vitest";
import {
  clearPendingPick,
  getOutcome,
  getPendingPick,
  isChoice,
  parsePick,
  parsePlayerName,
  setPendingPick,
} from "./rps.js";

describe("Rock paper scissors", () => {
  test("isChoice", () => {
    expect(isChoice("rock")).toBe(true);
    expect(isChoice("paper")).toBe(true);
    expect(isChoice("scissors")).toBe(true);
    expect(isChoice("lizard")).toBe(false);
    expect(isChoice(1)).toBe(false);
    expect(isChoice(undefined)).toBe(false);
  });

  test("parsePlayerName", () => {
    expect(parsePlayerName("  Ana ")).toBe("Ana");
    expect(parsePlayerName("")).toBeNull();
    expect(parsePlayerName("   ")).toBeNull();
    expect(parsePlayerName("a".repeat(21))).toBeNull();
    expect(parsePlayerName(42)).toBeNull();
  });

  test("parsePick", () => {
    expect(parsePick({ choice: "rock", name: " Ana " })).toEqual({
      choice: "rock",
      name: "Ana",
    });
    expect(parsePick({ choice: "lizard", name: "Ana" })).toBeNull();
    expect(parsePick({ choice: "rock" })).toBeNull();
    expect(parsePick("rock")).toBeNull();
    expect(parsePick(null)).toBeNull();
  });

  test("getOutcome", () => {
    expect(getOutcome("rock", "scissors")).toBe("win");
    expect(getOutcome("paper", "rock")).toBe("win");
    expect(getOutcome("scissors", "paper")).toBe("win");
    expect(getOutcome("scissors", "rock")).toBe("lose");
    expect(getOutcome("rock", "paper")).toBe("lose");
    expect(getOutcome("paper", "scissors")).toBe("lose");
    expect(getOutcome("rock", "rock")).toBe("draw");
  });

  test("pending pick", () => {
    const pick = { identityKey: "u:1", name: "Ana", choice: "rock" } as const;

    expect(getPendingPick("ROOM01")).toBeUndefined();
    setPendingPick("ROOM01", pick);
    expect(getPendingPick("ROOM01")).toEqual(pick);
    expect(getPendingPick("ROOM02")).toBeUndefined();
    clearPendingPick("ROOM01");
    expect(getPendingPick("ROOM01")).toBeUndefined();
  });
});
```

### `backend/src/sockets/types.ts`

Complete server event and acknowledgement contract.

Complete final file:

```ts
import type { DefaultEventsMap, Server, Socket } from "socket.io";
import type { Actor } from "../api/common.js";
import type { Room } from "../rooms/rooms.js";
import type { Choice, Outcome } from "../rps/rps.js";
export interface RoomState {
  code: string;
  settings: { focusSeconds: number; breakSeconds: number };
  startedAt: number | null;
  serverNow: number;
  messages: ChatMessage[];
}
export interface ChatMessage {
  senderId: string;
  id: string;
  sender: string;
  text: string;
}
export interface RpsResult {
  yours: Choice;
  theirs: Choice;
  opponentName: string;
  outcome: Outcome;
}
export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };
export type Ack = (reply: Reply<RoomState | null>) => void;
export interface ClientEvents {
  "room:create": (settings: unknown, ack: Ack) => void;
  "room:join": (code: unknown, ack: Ack) => void;
  "room:leave": (ack: Ack) => void;
  "room:start": (ack: Ack) => void;
  "chat:message": (text: unknown, ack: Ack) => void;
  "rps:pick": (choice: unknown, ack: Ack) => void;
}
export interface ServerEvents {
  "friends:refresh": () => void;
  "room:closed": (message: { code: string; reason: string }) => void;
  "timer:state": (state: RoomState) => void;
  "chat:message": (message: ChatMessage) => void;
  "rps:waiting": () => void;
  "rps:result": (result: RpsResult) => void;
  ejected: () => void;
}
export interface SocketData {
  actor: Actor;
  token: string;
  name: string;
  membership?: { room: Room };
}
export type TypedServer = Server<
  ClientEvents,
  ServerEvents,
  DefaultEventsMap,
  SocketData
>;
export type TypedSocket = Socket<
  ClientEvents,
  ServerEvents,
  DefaultEventsMap,
  SocketData
>;
```

### `backend/src/sockets/registerSocketHandlers.ts`

Complete authenticated server integration. This replaces the old chat.ts, room.ts and rps.ts socket modules, which were removed in section 2.

Complete final file:

```ts
import { Participants } from "../rooms/participants.js";
import { randomUUID } from "node:crypto";
import {
  ApiError,
  text,
  type Actor,
  type Context,
  type Identity,
} from "../api/common.js";
import { endIdentity } from "../api/lifecycle.js";
import { tokenHash } from "../auth/auth.service.js";
import { addFocusedSeconds, recordMatch } from "../stats/stats.service.js";
import {
  addChatMessage,
  createRoom,
  deleteEmptyRoom,
  getRoom,
  roomState,
  startRoom,
  type Room,
} from "../rooms/rooms.js";
import {
  clearPendingPick,
  getOutcome,
  getPendingPick,
  isChoice,
  setPendingPick,
} from "../rps/rps.js";
import type { Ack, RoomState, TypedServer, TypedSocket } from "./types.js";

async function identify(ctx: Context, token: unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new ApiError(401, "A valid Bearer token is required");
  const hash = tokenHash(token);
  const session = await ctx.db.authSession.findUnique({
    where: { tokenHash: hash },
    include: { user: true },
  });
  if (session && session.expiresAt > ctx.now()) {
    const actor: Actor = {
      userId: session.userId,
      guestSessionId: null,
      authSessionId: session.id,
    };
    return { actor, token, name: session.user.username };
  }
  const guest = await ctx.db.guestSession.findUnique({
    where: { tokenHash: hash },
  });
  if (guest && guest.expiresAt > ctx.now()) {
    const actor: Actor = { userId: null, guestSessionId: guest.id };
    return { actor, token, name: guest.displayName };
  }
  throw new ApiError(401, "Session expired or invalid");
}
const keyOf = (who: Identity) =>
  who.userId !== null ? `u:${who.userId}` : `g:${who.guestSessionId ?? ""}`;

export function registerSocketHandlers(io: TypedServer, ctx: Context) {
  const active = new Map<string, Set<TypedSocket>>();
  const friendTargets = new Map<number, Set<number>>();
  const participants = new Participants();
  const guestTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const roomTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const creatorTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const pendingCycles = new WeakMap<Room, number>();
  let stopping = false;
  const now = () => ctx.now().getTime();
  const report = (error: unknown) => {
    console.error("Realtime operation failed", error);
  };
  // Serialize mutations across tabs so membership, credit and picks cannot race.
  // This is intentionally a single-process queue for this in-memory server.
  let queue: Promise<void> = Promise.resolve();
  function enqueue(action: () => Promise<void>) {
    queue = queue.then(action).catch(report);
  }
  function connected(key: string) {
    return [...(active.get(key) ?? [])].filter((socket) => socket.connected);
  }
  function roomSockets(key: string, room: Room) {
    return connected(key).filter(
      (socket) => socket.data.membership?.room === room,
    );
  }
  async function notifyFriends(userId: number | null) {
    if (userId === null || stopping) return;
    try {
      const rows = await ctx.db.friendship.findMany({
        where: {
          status: "ACCEPTED",
          OR: [{ requesterId: userId }, { addresseeId: userId }],
        },
        select: { requesterId: true, addresseeId: true },
      });
      const current = new Set(
        rows.map((row) =>
          row.requesterId === userId ? row.addresseeId : row.requesterId,
        ),
      );
      const targets = new Set([
        ...(friendTargets.get(userId) ?? []),
        ...current,
      ]);
      // Remember prior recipients while online so account deletion can refresh
      // their lists even after the friendship rows have cascaded away.
      if (connected(keyOf({ userId, guestSessionId: null })).length > 0)
        friendTargets.set(userId, current);
      else friendTargets.delete(userId);
      for (const id of targets)
        for (const tab of connected(
          keyOf({ userId: id, guestSessionId: null }),
        ))
          tab.emit("friends:refresh");
    } catch (error) {
      report(error);
    }
  }
  function clearGuestTimer(key: string) {
    const timer = guestTimers.get(key);
    if (timer) clearTimeout(timer);
    guestTimers.delete(key);
  }
  function clearRoomTimer(code: string) {
    const timer = roomTimers.get(code);
    if (timer) clearTimeout(timer);
    roomTimers.delete(code);
  }
  function clearCreatorTimer(code: string) {
    const timer = creatorTimers.get(code);
    if (timer) clearTimeout(timer);
    creatorTimers.delete(code);
  }
  async function closeWaitingRoom(room: Room) {
    clearCreatorTimer(room.code);
    if (
      stopping ||
      getRoom(room.code) !== room ||
      room.startedAt !== null ||
      participants.roomOf(room.creatorKey) === room
    )
      return;
    clearRoomTimer(room.code);
    clearPendingPick(room.code);
    for (const member of io.sockets.sockets.values()) {
      if (member.data.membership?.room !== room) continue;
      member.emit("room:closed", {
        code: room.code,
        reason: "The creator left before starting the room",
      });
      await leave(member, now());
    }
    deleteEmptyRoom(room);
  }
  function scheduleCreatorCleanup(room: Room, at: number) {
    clearCreatorTimer(room.code);
    const timer = setTimeout(
      () => {
        creatorTimers.delete(room.code);
        enqueue(() => closeWaitingRoom(room));
      },
      Math.max(0, at + 15000 - now()),
    );
    creatorTimers.set(room.code, timer);
  }
  async function leave(socket: TypedSocket, at: number, grace = false) {
    const room = socket.data.membership?.room;
    if (!room) return;
    delete socket.data.membership;
    const key = keyOf(socket.data.actor);
    const result = participants.leave(key, socket.id, at);
    await socket.leave(room.code);
    if (result?.finished && getPendingPick(room.code)?.identityKey === key)
      clearPendingPick(room.code);
    if (room.members.size === 0) {
      clearRoomTimer(room.code);
      if (grace && !stopping) {
        const timer = setTimeout(
          () => {
            roomTimers.delete(room.code);
            deleteEmptyRoom(room);
          },
          Math.max(0, at + 15000 - now()),
        );
        roomTimers.set(room.code, timer);
      } else deleteEmptyRoom(room);
    }
    if (
      result?.finished &&
      key === room.creatorKey &&
      room.startedAt === null &&
      !stopping
    ) {
      if (grace) scheduleCreatorCleanup(room, at);
      else await closeWaitingRoom(room);
    }
    await notifyFriends(socket.data.actor.userId);
    if (result?.finished && socket.data.actor.userId !== null) {
      let seconds = result.seconds;
      while (seconds > 0) {
        const chunk = Math.min(seconds, 86400);
        await addFocusedSeconds(ctx, socket.data.actor.userId, chunk);
        seconds -= chunk;
      }
    }
  }
  async function join(socket: TypedSocket, room: Room) {
    if (stopping || !socket.connected)
      throw new ApiError(409, "Connection closed");
    const key = keyOf(socket.data.actor);
    // Reject another room while any tab/device still belongs to the first one.
    participants.join(key, socket.id, room, now());
    clearRoomTimer(room.code);
    if (key === room.creatorKey) clearCreatorTimer(room.code);
    socket.data.membership = { room };
    await socket.join(room.code);
    await notifyFriends(socket.data.actor.userId);
    return roomState(room, now());
  }
  function scheduleGuestCleanup(socket: TypedSocket, at: number) {
    const key = keyOf(socket.data.actor);
    if (
      socket.data.actor.guestSessionId === null ||
      connected(key).length > 0 ||
      stopping
    )
      return;
    clearGuestTimer(key);
    const timer = setTimeout(
      () => {
        guestTimers.delete(key);
        enqueue(async () => {
          if (connected(key).length === 0)
            await endIdentity(ctx, socket.data.actor);
        });
      },
      Math.max(0, at + 15000 - now()),
    );
    guestTimers.set(key, timer);
  }
  async function validatedOpponent(key: string, room: Room) {
    for (const candidate of roomSockets(key, room)) {
      try {
        const identity = await identify(ctx, candidate.data.token);
        candidate.data.name = identity.name;
        if (candidate.connected && candidate.data.membership?.room === room)
          return candidate;
      } catch {
        candidate.emit("ejected");
        candidate.disconnect(true);
      }
    }
    return null;
  }
  const isConnected = (socket: TypedSocket) => socket.connected;
  io.use((socket, next) => {
    void identify(ctx, socket.handshake.auth.token).then(
      (identity) => {
        Object.assign(socket.data, identity);
        next();
      },
      () => {
        next(new Error("Session expired or invalid"));
      },
    );
  });
  io.on("connection", (socket) => {
    const key = keyOf(socket.data.actor);
    clearGuestTimer(key);
    const sockets = active.get(key) ?? new Set<TypedSocket>();
    sockets.add(socket);
    active.set(key, sockets);
    enqueue(() => notifyFriends(socket.data.actor.userId));
    function run(ack: Ack, action: () => Promise<RoomState | null>) {
      if (typeof ack !== "function") return;
      enqueue(async () => {
        try {
          if (stopping || !socket.connected)
            throw new ApiError(409, "Connection closed");
          const identity = await identify(ctx, socket.data.token).catch(
            (error: unknown) => {
              socket.emit("ejected");
              socket.disconnect(true);
              throw error;
            },
          );
          if (!isConnected(socket))
            throw new ApiError(409, "Connection closed");
          socket.data.name = identity.name;
          ack({ ok: true, value: await action() });
        } catch (error) {
          if (!(error instanceof ApiError)) report(error);
          ack({
            ok: false,
            error:
              error instanceof ApiError
                ? error.message
                : "Realtime operation failed",
          });
        }
      });
    }
    const requireRoom = () => {
      const room = socket.data.membership?.room;
      if (!room) throw new ApiError(404, "Join a room first");
      return room;
    };
    socket.on("room:create", (settings, ack) => {
      run(ack, async () => {
        if (participants.roomOf(key))
          throw new ApiError(
            409,
            "Leave your current room in all tabs before creating another",
          );
        const room = createRoom(settings, key);
        try {
          return await join(socket, room);
        } catch (error) {
          deleteEmptyRoom(room);
          throw error;
        }
      });
    });
    socket.on("room:join", (code, ack) => {
      run(ack, () => {
        if (
          typeof code !== "string" ||
          !/^[A-HJ-NP-Z2-9]{6}$/i.test(code.trim())
        )
          throw new ApiError(400, "Invalid room code");
        const room = getRoom(code);
        if (!room) throw new ApiError(404, "Room not found");
        return join(socket, room);
      });
    });
    socket.on("room:leave", (ack) => {
      run(ack, async () => {
        await leave(socket, now());
        return null;
      });
    });
    socket.on("room:start", (ack) => {
      run(ack, () => {
        const room = requireRoom();
        startRoom(room, now(), key);
        clearCreatorTimer(room.code);
        const state = roomState(room, now());
        io.to(room.code).emit("timer:state", state);
        return Promise.resolve(state);
      });
    });
    socket.on("chat:message", (value, ack) => {
      run(ack, () => {
        const room = requireRoom();
        const message = {
          senderId: socket.id,
          id: randomUUID(),
          sender: socket.data.name,
          text: text(value, "message", 500),
        };
        addChatMessage(room, message);
        io.to(room.code).emit("chat:message", message);
        return Promise.resolve(null);
      });
    });
    socket.on("rps:pick", (choice, ack) => {
      run(ack, async () => {
        const room = requireRoom();
        if (!isChoice(choice)) throw new ApiError(400, "Invalid choice");
        if (
          room.startedAt === null ||
          ((now() - room.startedAt) / 1000) %
            (room.settings.focusSeconds + room.settings.breakSeconds) <
            room.settings.focusSeconds
        )
          throw new ApiError(409, "Games are available during breaks");
        const cycle = Math.floor(
          (now() - room.startedAt) /
            1000 /
            (room.settings.focusSeconds + room.settings.breakSeconds),
        );
        if (pendingCycles.get(room) !== cycle) clearPendingPick(room.code);
        pendingCycles.set(room, cycle);
        const mine = { identityKey: key, name: socket.data.name, choice };
        const waiting = getPendingPick(room.code);
        const opponent =
          waiting && waiting.identityKey !== key
            ? await validatedOpponent(waiting.identityKey, room)
            : null;
        if (!waiting || !opponent) {
          setPendingPick(room.code, mine);
          for (const tab of roomSockets(key, room)) tab.emit("rps:waiting");
          return null;
        }
        clearPendingPick(room.code);
        if (!socket.connected || socket.data.membership?.room !== room)
          throw new ApiError(409, "Connection closed; pick again");
        const outcome = getOutcome(choice, waiting.choice);
        if (outcome !== "draw") {
          const winner = outcome === "win" ? socket : opponent;
          const loser = outcome === "win" ? opponent : socket;
          await recordMatch(
            ctx,
            winner.data.actor.userId,
            loser.data.actor.userId,
          );
        }
        for (const tab of roomSockets(key, room))
          tab.emit("rps:result", {
            yours: choice,
            theirs: waiting.choice,
            opponentName: opponent.data.name,
            outcome,
          });
        for (const tab of roomSockets(waiting.identityKey, room))
          tab.emit("rps:result", {
            yours: waiting.choice,
            theirs: choice,
            opponentName: socket.data.name,
            outcome: getOutcome(waiting.choice, choice),
          });
        return null;
      });
    });
    socket.on("disconnect", () => {
      const at = now();
      const group = active.get(key);
      group?.delete(socket);
      if (group?.size === 0) active.delete(key);
      enqueue(async () => {
        try {
          await leave(socket, at, true);
        } finally {
          scheduleGuestCleanup(socket, at);
          await notifyFriends(socket.data.actor.userId);
        }
      });
    });
  });
  ctx.realtime = {
    presence: (id) => {
      const key = keyOf({ userId: id, guestSessionId: null });
      const sockets = connected(key);
      return {
        online: sockets.length > 0,
        roomCode:
          sockets.find((socket) => socket.data.membership)?.data.membership
            ?.room.code ?? null,
      };
    },
    eject: (who) => {
      for (const socket of connected(keyOf(who))) {
        socket.emit("ejected");
        socket.disconnect(true);
      }
    },
  };
  const sweeper = setInterval(() => {
    for (const sockets of active.values())
      for (const socket of sockets)
        enqueue(async () => {
          if (!socket.connected) return;
          try {
            await identify(ctx, socket.data.token);
          } catch {
            socket.emit("ejected");
            socket.disconnect(true);
          }
        });
  }, 10000);
  sweeper.unref();
  return async () => {
    stopping = true;
    clearInterval(sweeper);
    for (const timer of guestTimers.values()) clearTimeout(timer);
    for (const timer of roomTimers.values()) clearTimeout(timer);
    for (const timer of creatorTimers.values()) clearTimeout(timer);
    await new Promise<void>((resolve) => {
      void io.close(() => {
        resolve();
      });
    });
    await queue;
  };
}
```

### `backend/src/index.ts`

Wrap your existing application in an HTTP server and stop realtime before disconnecting Prisma.

Complete final file:

```ts
import { createServer } from "node:http";
import { Server } from "socket.io";
import type { Context } from "./api/common.js";
import { registerSocketHandlers } from "./sockets/registerSocketHandlers.js";
import type { TypedServer } from "./sockets/types.js";
import { cleanupExpiredSessions } from "./api/lifecycle.js";
import { createApp } from "./app.js";
import { providersFromEnv } from "./auth/oauth.providers.js";
import { consoleMailer, type Mailer } from "./mail/mailer.js";
import { createSmtpMailer, smtpConfigFromEnv } from "./mail/smtp.js";
import { prisma } from "./prisma.js";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be between 1 and 65535");

const trustProxy = Number(process.env.TRUST_PROXY ?? 0);
if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 10)
  throw new Error("TRUST_PROXY must be an integer between 0 and 10");

function createMailer(): Mailer {
  const config = smtpConfigFromEnv(process.env);
  if (!config) {
    if (process.env.NODE_ENV === "production")
      throw new Error("SMTP_USER and SMTP_PASSWORD are required in production");
    console.warn("SMTP_USER is not set: emails are only logged, not sent");
    return consoleMailer;
  }
  const smtp = createSmtpMailer(config);
  smtp
    .verify()
    .then(() => {
      console.log(`Email ready: sending as ${config.from}`);
    })
    .catch((error: unknown) => {
      console.error("Could not log in to the SMTP server", error);
    });
  return smtp.mailer;
}

new URL(process.env.FRONTEND_URL ?? "http://localhost:5173");
const ctx: Context = {
  db: prisma,
  now: () => new Date(),
  mailer: createMailer(),
  oauth: providersFromEnv(process.env),
};

const app = createApp(ctx, {
  trustProxy,
  origins: (process.env.CORS_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim()),
  onError: (error) => {
    console.error("API request failed", error);
  },
});

const server = createServer(app);
const io: TypedServer = new Server(server, {
  cors: {
    origin: (process.env.CORS_ORIGIN ?? "http://localhost:5173")
      .split(",")
      .map((origin) => origin.trim()),
  },
  maxHttpBufferSize: 16384,
});
const stopRealtime = registerSocketHandlers(io, ctx);
server.listen(port, () => {
  console.log(`WePomodoro API listening on port ${port}`);
});

let cleaning: Promise<void> | null = null;
const worker = setInterval(() => {
  if (cleaning) return;
  cleaning = cleanupExpiredSessions(ctx)
    .catch((error: unknown) => {
      console.error("Expired session cleanup failed", error);
    })
    .finally(() => {
      cleaning = null;
    });
}, 60_000);

worker.unref();

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  clearInterval(worker);
  const forced = setTimeout(() => {
    console.error("Graceful shutdown timed out; forcing exit");
    process.exit(1);
  }, 10000);
  forced.unref();
  const closed = stopRealtime();
  // Idle keep-alive connections would otherwise hold server.close() open.
  server.closeIdleConnections();
  await closed;
  await cleaning;
  await prisma.$disconnect();
  process.exit(0);
}

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => void shutdown());
```

## 5. Browser socket, room client and shared timer

Create these directories:

```bash
mkdir -p frontend/src/hooks frontend/src/lib
```

Keep backend and frontend event types in agreement. `roomClient` preserves `createRoom(settings)` and `joinRoom(code)`. `leaveRoom()` now returns a Promise, and RoomPage awaits it. The socket opens for any authenticated page so friends can see online presence even outside a room. It refreshes its token when the auth store changes and disconnects on logout/ejection.

A `room:closed` event clears the local room snapshot; RoomPage returns to `/create` when the server closes an abandoned waiting room. The module-level room snapshot caches `timer:state` and the room’s last 100 chat messages even before the room component mounts. Joining receives the server’s history. Live messages update this shared snapshot even while Chat is unmounted during focus time; message updates preserve the timer’s clock-offset timestamps. Route cleanup is delayed by one task to survive React StrictMode’s trial unmount. Automatic transport reconnect rejoins the desired room; a full page reload rejoins through RoomPage using the route code.

### `frontend/src/roomTypes.ts`

Complete matching frontend protocol types.

Complete final file:

```ts
import type { Choice, RpsResult } from "./lib/rps";
export interface RoomSettings {
  focusSeconds: number;
  breakSeconds: number;
}
export interface RoomHandle {
  code: string;
  settings: RoomSettings;
}
export interface RoomState extends RoomHandle {
  startedAt: number | null;
  serverNow: number;
  messages: ChatMessage[];
}
export interface ChatMessage {
  senderId: string;
  id: string;
  sender: string;
  text: string;
}
export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };
export type Ack = (reply: Reply<RoomState | null>) => void;
export interface ClientEvents {
  "room:create": (settings: RoomSettings, ack: Ack) => void;
  "room:join": (code: string, ack: Ack) => void;
  "room:leave": (ack: Ack) => void;
  "room:start": (ack: Ack) => void;
  "chat:message": (text: string, ack: Ack) => void;
  "rps:pick": (choice: Choice, ack: Ack) => void;
}
export interface ServerEvents {
  "friends:refresh": () => void;
  "room:closed": (message: { code: string; reason: string }) => void;
  "timer:state": (state: RoomState) => void;
  "chat:message": (message: ChatMessage) => void;
  "rps:waiting": () => void;
  "rps:result": (result: RpsResult) => void;
  ejected: () => void;
}
```

### `frontend/src/socket.ts`

One authenticated browser socket shared by rooms, chat and games.

Complete final file:

```ts
import { io, type Socket } from "socket.io-client";
import { useAuthStore } from "./authStore";
import { eject } from "./api";
import type { ClientEvents, ServerEvents } from "./roomTypes";
export const socket: Socket<ServerEvents, ClientEvents> = io({
  autoConnect: false,
});
socket.on("ejected", () => {
  socket.disconnect();
  eject();
});
socket.on("connect_error", (error) => {
  if (/Session expired or invalid/i.test(error.message)) {
    socket.disconnect();
    eject();
  }
});
function syncToken() {
  socket.disconnect();
  const token = useAuthStore.getState().token;
  if (token) {
    socket.auth = { token };
    socket.connect();
  }
}
useAuthStore.subscribe((state, previous) => {
  if (state.token !== previous.token) syncToken();
});
syncToken();
export function connectSocket(): Promise<void> {
  if (!useAuthStore.getState().token)
    return Promise.reject(new Error("Sign in first"));
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      socket.off("connect", connected);
      socket.off("connect_error", failed);
    };
    const connected = () => {
      cleanup();
      resolve();
    };
    const failed = (error: Error) => {
      cleanup();
      reject(error);
    };
    const timer = setTimeout(() => {
      failed(new Error("Could not connect to the room server"));
    }, 10000);
    socket.once("connect", connected);
    socket.once("connect_error", failed);
    socket.connect();
  });
}
```

### `frontend/src/roomClient.ts`

Replace the tab-local room map with acknowledged socket requests and a subscribable snapshot.

Complete final file:

```ts
import { socket, connectSocket } from "./socket";
import type { Ack, RoomHandle, RoomSettings, RoomState } from "./roomTypes";
export type { RoomHandle, RoomSettings } from "./roomTypes";
type Snapshot = RoomState & { receivedAt: number };
let current: Snapshot | null = null;
let roomError = "";
export const getRoomError = () => roomError;
let desiredCode: string | null = null;
const listeners = new Set<() => void>();
export const subscribeRoom = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const getRoomSnapshot = () => current;
function publish(state: RoomState | null) {
  if (state) roomError = "";
  current = state ? { ...state, receivedAt: Date.now() } : null;
  for (const listener of listeners) listener();
}
export async function request(
  send: (ack: Ack) => void,
): Promise<RoomState | null> {
  await connectSocket();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error("Room server did not respond; reconnect before retrying"),
      );
    }, 10000);
    send((reply) => {
      clearTimeout(timer);
      if (reply.ok) resolve(reply.value);
      else reject(new Error(reply.error));
    });
  });
}
function accept(state: RoomState | null): RoomState {
  if (!state) throw new Error("Missing room state");
  desiredCode = state.code;
  publish(state);
  return state;
}
export async function createRoom(settings: RoomSettings): Promise<RoomHandle> {
  return accept(
    await request((ack) => socket.emit("room:create", settings, ack)),
  );
}
export async function joinRoom(code: string): Promise<RoomHandle> {
  return accept(
    await request((ack) =>
      socket.emit("room:join", code.trim().toUpperCase(), ack),
    ),
  );
}
export async function leaveRoom(): Promise<void> {
  desiredCode = null;
  await request((ack) => socket.emit("room:leave", ack));
  publish(null);
}
export async function startRoom(): Promise<void> {
  accept(await request((ack) => socket.emit("room:start", ack)));
}
socket.on("room:closed", ({ code }) => {
  if (code !== desiredCode) return;
  desiredCode = null;
  roomError = "";
  publish(null);
});
socket.on("chat:message", (message) => {
  if (!current) return;
  // Preserve receivedAt/serverNow: chat must not change the timer's clock offset.
  current = {
    ...current,
    messages: [
      ...current.messages.filter((item) => item.id !== message.id),
      message,
    ].slice(-100),
  };
  for (const listener of listeners) listener();
});
socket.on("timer:state", (state) => {
  if (state.code === desiredCode) publish(state);
});
socket.on("connect", () => {
  if (desiredCode)
    void joinRoom(desiredCode).catch((error: unknown) => {
      roomError =
        error instanceof Error ? error.message : "Could not rejoin room";
      publish(null);
    });
});
socket.on("disconnect", () => {
  publish(null);
});

// Delay cleanup by one task so React StrictMode's trial unmount can cancel it.
let routeLeaveTimer: ReturnType<typeof setTimeout> | null = null;
export function retainRoomRoute() {
  if (routeLeaveTimer !== null) clearTimeout(routeLeaveTimer);
  routeLeaveTimer = null;
}
export function releaseRoomRoute() {
  routeLeaveTimer = setTimeout(() => {
    routeLeaveTimer = null;
    if (desiredCode)
      void leaveRoom().catch(() => {
        socket.disconnect();
      });
  }, 0);
}
```

### `frontend/src/hooks/useRoom.ts`

Compute phase and remaining time from the server snapshot and clock offset.

Complete final file:

```ts
import { useEffect, useState, useSyncExternalStore } from "react";
import { getRoomSnapshot, subscribeRoom } from "../roomClient";
import { timerAt } from "../lib/timer";
export function useRoom() {
  const state = useSyncExternalStore(subscribeRoom, getRoomSnapshot);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 250);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return state
    ? {
        ...state,
        ...timerAt(
          state.startedAt,
          state.settings,
          now + state.serverNow - state.receivedAt,
        ),
      }
    : null;
}
```

### `frontend/src/lib/timer.ts`

Replace main’s temporary 7/5-second constants with per-room durations.

Complete final file:

```ts
export interface TimerSettings {
  focusSeconds: number;
  breakSeconds: number;
}
export function timerAt(
  startedAt: number | null,
  settings: TimerSettings,
  serverNow: number,
) {
  if (startedAt === null)
    return { phase: "waiting" as const, remaining: settings.focusSeconds };
  const elapsed = Math.max(0, (serverNow - startedAt) / 1000);
  const position = elapsed % (settings.focusSeconds + settings.breakSeconds);
  const focus = position < settings.focusSeconds;
  return {
    phase: focus ? ("focus" as const) : ("break" as const),
    remaining: Math.ceil(
      focus
        ? settings.focusSeconds - position
        : settings.focusSeconds + settings.breakSeconds - position,
    ),
  };
}
export function formatTime(seconds: number): string {
  const value = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(value / 3600)).padStart(2, "0")}h : ${String(Math.floor(value / 60) % 60).padStart(2, "0")}m : ${String(value % 60).padStart(2, "0")}s`;
}
```

### `frontend/src/lib/timer.test.ts`

Replace main’s old formatting expectations with shared-timer boundary checks.

Complete final file:

```ts
import { expect, test } from "vitest";
import { timerAt, formatTime } from "./timer";
const settings = { focusSeconds: 60, breakSeconds: 30 };
test("waiting, boundaries, and subsequent cycles use room settings", () => {
  expect(timerAt(null, settings, 999)).toEqual({
    phase: "waiting",
    remaining: 60,
  });
  expect(timerAt(1000, settings, 1000)).toEqual({
    phase: "focus",
    remaining: 60,
  });
  expect(timerAt(1000, settings, 61000)).toEqual({
    phase: "break",
    remaining: 30,
  });
  expect(timerAt(1000, settings, 91000)).toEqual({
    phase: "focus",
    remaining: 60,
  });
  expect(timerAt(1000, settings, 91500).remaining).toBe(60);
});
test("formats durations without wrapping hours", () => {
  expect(formatTime(3661)).toBe("01h : 01m : 01s");
  expect(formatTime(86400)).toBe("24h : 00m : 00s");
});
```

### `frontend/src/main.tsx`

Import the socket module once so authenticated users outside a room also have presence.

Complete final file:

```tsx
import "./socket";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { BrowserRouter } from "react-router";

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found");
createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
```

### `frontend/vite.config.ts`

Preserve the Docker backend API target and add the WebSocket proxy. For running Vite directly on the host instead of in Compose, change both backend targets to http://localhost:3000.

Complete final file:

```ts
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": "http://backend:3000",
      "/socket.io": { target: "http://backend:3000", ws: true },
    },
  },
});
```

## 6. Keep your routes and UI; connect the room components

`frontend/src/App.tsx` and `frontend/src/pages/Home.tsx` need no edits after restoring them from `f93e53b` in section 2. Keep the existing route tree and authentication UI. Do not add main’s `/room/join` or `/room/:code/rps` routes.

CreatePanel keeps the existing create/share/join flow. Normalize the Join input to uppercase, limit it to six characters, and make Start studying await the server’s start acknowledgement before navigating. CreatePanel sends the start request when the creator presses Start studying, then enters the room. RoomPage joins without starting and awaits Leave. Timer is display-only. The Room layout keeps the existing Motion transitions, responsive break layout, chat panel and games menu.

### `frontend/src/components/TimeInputControl.tsx`

Add an optional maximum while keeping the existing input styling. CreatePanel passes 60 to both the Study and Break inputs. Clamp typed values and stop the + button at the configured maximum.

Complete final file:

```tsx
export default function TimeInputControl({
  label,
  value,
  onChange,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  max?: number;
}) {
  const handleDecrement = () => {
    if (value > 1) onChange(value - 1);
  };

  const handleIncrement = () => {
    if (max === undefined || value < max) onChange(value + 1);
  };

  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-gray-600">{label}</label>
      <div className="flex items-center border border-gray-200 rounded-full bg-gray-50 overflow-hidden shadow-sm">
        <button
          type="button"
          onClick={handleDecrement}
          className="px-4 py-2 text-gray-500 hover:bg-gray-200 transition-colors font-bold cursor-pointer"
        >
          -
        </button>

        <input
          type="number"
          min={1}
          max={max}
          step={1}
          value={value}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isFinite(next))
              onChange(
                Math.max(
                  1,
                  Math.min(max ?? Number.MAX_SAFE_INTEGER, Math.trunc(next)),
                ),
              );
          }}
          className="w-16 text-center bg-transparent focus:outline-none text-sm font-medium text-gray-800 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [-moz-appearance:textfield]"
        />

        <button
          type="button"
          onClick={handleIncrement}
          disabled={max !== undefined && value >= max}
          className="px-4 py-2 text-gray-500 hover:bg-gray-200 transition-colors font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          +
        </button>
      </div>
    </div>
  );
}
```

### `frontend/src/components/CreatePanel.tsx`

Preserve the current panel and normalize room codes to the selected six-character uppercase format.

Complete final file:

```tsx
import { useState } from "react";
import { useNavigate } from "react-router";
import { FormHeader } from "./FormHeader";
import FormWrapper from "./FormWrapper";
import { SubmitButton } from "./SubmitButton";
import TimeInputControl from "./TimeInputControl";
import {
  createRoom,
  joinRoom,
  startRoom,
  type RoomHandle,
} from "../roomClient";
import { errMsg } from "../api";

type PanelMode = "idle" | "create" | "join";

export default function CreatePanel() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<PanelMode>("idle");
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [created, setCreated] = useState<RoomHandle | null>(null);
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const cancel = () => {
    setMode("idle");
    setCode("");
    setError("");
  };

  const handleAction = async (target: "create" | "join") => {
    if (mode === "idle") {
      setMode(target);
      return;
    }
    if (mode !== target) return;
    setError("");
    try {
      if (target === "create") {
        setCreated(
          await createRoom({
            focusSeconds: focusMinutes * 60,
            breakSeconds: breakMinutes * 60,
          }),
        );
      } else {
        const trimmed = code.trim().toUpperCase();
        if (!trimmed) return;
        const room = await joinRoom(trimmed);
        void navigate(`/room/${room.code}`);
      }
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const handleStart = async () => {
    if (!created) return;
    setError("");
    try {
      await startRoom();
      void navigate(`/room/${created.code}`);
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const copy = async () => {
    if (!created) return;
    await navigator.clipboard.writeText(created.code);
    setCopied(true);
  };

  if (created)
    return (
      <div className="w-full max-w-md min-h-[450px] flex justify-center items-center">
        <FormWrapper>
          <FormHeader
            title="Room ready"
            subtitle="Share the code or start studying"
          />
          <p className="my-6 select-all text-center font-mono text-4xl tracking-widest text-gray-900 dark:text-white">
            {created.code}
          </p>
          <div className="flex flex-col gap-3">
            <SubmitButton onClick={() => void copy()}>
              {copied ? "Copied" : "Copy code"}
            </SubmitButton>
            <SubmitButton onClick={() => void handleStart()}>
              Start studying
            </SubmitButton>
          </div>
          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        </FormWrapper>
      </div>
    );

  return (
    <div className="w-full max-w-md min-h-[450px] flex justify-center items-center">
      <FormWrapper>
        <FormHeader title="Join the session" subtitle="Come on bro" />
        <div className="relative flex flex-col items-center justify-center w-full">
          {/* Create: hidden while joining */}
          <div
            className={`flex flex-col items-center w-full transition-all duration-500 ease-out overflow-hidden
            ${mode === "join" ? "max-h-0 opacity-0 pointer-events-none transform -translate-y-4" : "max-h-48 opacity-100 transform translate-y-0"}
          `}
          >
            <div
              className={`grid grid-cols-2 gap-4 transition-all duration-500 ease-out overflow-hidden w-full
              ${mode === "create" ? "max-h-20 opacity-100 mb-4 transform scale-100" : "max-h-0 opacity-0 mb-0 transform scale-95"}
            `}
            >
              <TimeInputControl
                label="Study (min)"
                max={60}
                value={focusMinutes}
                onChange={setFocusMinutes}
              />
              <TimeInputControl
                label="Break (min)"
                max={60}
                value={breakMinutes}
                onChange={setBreakMinutes}
              />
            </div>
            <SubmitButton onClick={() => void handleAction("create")}>
              Create Room
            </SubmitButton>
          </div>

          {/* Join: hidden while creating */}
          <div
            className={`flex flex-col items-center w-full transition-all duration-500 ease-out overflow-hidden
            ${mode === "create" ? "max-h-0 opacity-0 pointer-events-none transform translate-y-4" : "max-h-48 opacity-100 transform translate-y-0 mt-4"}
            ${mode === "join" ? "mt-0" : ""}
          `}
          >
            <div
              className={`transition-all duration-500 ease-out overflow-hidden flex flex-col items-center w-full
              ${mode === "join" ? "max-h-20 opacity-100 mb-4 transform scale-100" : "max-h-0 opacity-0 mb-0 transform scale-95"}
            `}
            >
              <input
                type="text"
                maxLength={6}
                autoCapitalize="characters"
                spellCheck={false}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                }}
                placeholder="Room code"
                className="px-4 py-3 border-2 border-black rounded-full font-mono focus:outline-none focus:border-red-600 placeholder:font-custom w-full dark:text-white"
              />
            </div>
            <SubmitButton onClick={() => void handleAction("join")}>
              Join Room
            </SubmitButton>
          </div>
        </div>

        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

        <div
          className={`flex items-center justify-center transition-all duration-500 ease-out mt-6 ${mode !== "idle" ? "opacity-100 transform translate-y-0" : "opacity-0 pointer-events-none transform translate-y-2"}`}
        >
          <button
            onClick={cancel}
            className="text-sm font-bold text-gray-400 hover:text-black transition-colors"
          >
            Cancel
          </button>
        </div>
      </FormWrapper>
    </div>
  );
}
```

### `frontend/src/pages/RoomPage.tsx`

Join without starting the timer, return to Create on room closure, report errors, clean up navigation and await room departure.

Complete final file:

```tsx
import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate, useParams } from "react-router";
import Room from "./Room";
import {
  getRoomError,
  subscribeRoom,
  joinRoom,
  leaveRoom,
  retainRoomRoute,
  releaseRoomRoute,
} from "../roomClient";
import { socket } from "../socket";
import { errMsg } from "../api";
export default function RoomPage() {
  const { code: routeCode = "" } = useParams();
  const code = routeCode.trim().toUpperCase();
  const navigate = useNavigate();
  const [joinedCode, setJoinedCode] = useState("");
  const connectionError = useSyncExternalStore(subscribeRoom, getRoomError);
  const [error, setError] = useState("");
  useEffect(() => {
    retainRoomRoute();
    const closed = (message: { code: string; reason: string }) => {
      if (message.code === code) void navigate("/create", { replace: true });
    };
    socket.on("room:closed", closed);
    const status = { cancelled: false };
    const isCancelled = () => status.cancelled;
    const fail = (err: unknown) => {
      if (!isCancelled()) setError(errMsg(err));
    };
    void joinRoom(code)
      .then(() => {
        if (isCancelled()) return;
        setJoinedCode(code);
      })
      .catch(fail);
    return () => {
      socket.off("room:closed", closed);
      releaseRoomRoute();
      status.cancelled = true;
    };
  }, [code, navigate]);
  const leave = async () => {
    try {
      await leaveRoom();
      void navigate("/create");
    } catch (err) {
      setError(errMsg(err));
    }
  };
  if (error || connectionError)
    return (
      <div className="flex-grow flex flex-col items-center justify-center gap-4 p-6">
        <p className="dark:text-white">{error || connectionError}</p>
        <button
          onClick={() => void navigate("/create")}
          className="text-red-600"
        >
          Back to rooms
        </button>
      </div>
    );
  if (joinedCode !== code)
    return (
      <div className="animate-pulse text-gray-500 p-8">Joining room...</div>
    );
  return (
    <>
      <Room />
      <div className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-full bg-white px-4 py-2 shadow-md dark:bg-slate-900">
        <span className="font-mono text-sm text-gray-900 dark:text-white">
          {code}
        </span>
        <button
          onClick={() => void leave()}
          className="text-sm font-semibold text-red-600"
        >
          Leave
        </button>
      </div>
    </>
  );
}
```

### `frontend/src/pages/Room.tsx`

Use server-derived phase and time while retaining your styled room layout.

Complete final file:

```tsx
import { motion, AnimatePresence, type Transition } from "motion/react";
import Timer from "../components/Timer";
import Chat from "../components/Chat";
import Games from "../components/Games";
import { useRoom } from "../hooks/useRoom";
export default function Room() {
  const room = useRoom();
  const smoothTransition: Transition = {
    type: "spring",
    bounce: 0.1,
    duration: 0.7,
  };
  if (!room)
    return <p className="p-8 dark:text-white">Reconnecting to room...</p>;
  if (room.phase === "waiting")
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center dark:text-white">
        Waiting for the creator to start the room...
      </div>
    );
  const isRestTime = room.phase === "break";
  return (
    <>
      <AnimatePresence>
        {isRestTime && (
          <motion.div
            key="break"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={smoothTransition}
            className="flex flex-col w-full h-dvh pt-14 p-4 md:p-6 gap-3 md:gap-4 md:flex-row items-stretch justify-center overflow-hidden"
          >
            <div className="w-full flex-1 min-h-0 overflow-y-auto md:h-full md:overflow-visible">
              <Games />
            </div>
            <div className="w-full h-44 max-h-[30vh] shrink-0 md:h-full md:max-h-none md:w-96">
              <Chat />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div
        layout
        transition={smoothTransition}
        className={`flex rounded-2xl items-center justify-center bg-white z-40 dark:bg-slate-900 ${isRestTime ? "fixed top-4 left-4 px-4 py-2 text-sm shadow-md border border-gray-100" : "fixed inset-12 m-auto w-fit h-fit text-5xl md:text-9xl font-custom-timer"}`}
      >
        <Timer remaining={room.remaining} />
      </motion.div>
    </>
  );
}
```

### `frontend/src/components/Timer.tsx`

Render the synchronized remaining time without a local countdown or phase toggle.

Complete final file:

```tsx
import { formatTime } from "../lib/timer";
export default function Timer({ remaining }: { remaining: number }) {
  return (
    <p className="dark:text-white dark:bg-slate-900">{formatTime(remaining)}</p>
  );
}
```

### `frontend/src/components/Chat.tsx`

Keep chat styling and render the shared room history, including join/reload snapshots and live messages received while the panel is hidden. Use trusted sender names and acknowledged sends.

Complete final file:

```tsx
import { useSyncExternalStore, useState, type SubmitEvent } from "react";
import { socket } from "../socket";
import { request, subscribeRoom, getRoomSnapshot } from "../roomClient";
import { errMsg } from "../api";

export default function Chat() {
  const room = useSyncExternalStore(subscribeRoom, getRoomSnapshot);
  const messages = room?.messages ?? [];
  const [inputText, setInputText] = useState("");
  const [error, setError] = useState("");
  const handleSendMessage = (event: SubmitEvent) => {
    event.preventDefault();
    const value = inputText.trim();
    if (!value) return;
    setError("");
    void request((ack) => socket.emit("chat:message", value, ack)).then(
      () => {
        setInputText("");
      },
      (err: unknown) => {
        setError(errMsg(err));
      },
    );
  };

  return (
    <div className="flex flex-col h-full p-4 bg-white rounded-3xl shadow-md border border-gray-100 dark:bg-slate-800">
      <div className="pb-4 mb-4">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">
          Room Chat
        </h3>
      </div>

      <div className="flex-grow overflow-y-auto space-y-4 pr-2 mb-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.senderId === socket.id ? "items-end" : "items-start"}`}
          >
            <span className="text-[10px] text-gray-400 mb-1 px-1">
              {msg.sender}
            </span>
            <div
              className={`max-w-[80%] p-3.5 rounded-2xl text-sm ${
                msg.senderId === socket.id
                  ? "bg-red-600 text-white rounded-br-none"
                  : "bg-gray-100 text-gray-800 rounded-bl-none"
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <form
        onSubmit={handleSendMessage}
        className="flex min-w-0 w-full gap-2 pt-2 border-t border-gray-100 dark:border-slate-700"
      >
        <input
          type="text"
          maxLength={500}
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
          }}
          placeholder="Escribe un mensaje..."
          className="min-w-0 flex-1 bg-gray-50 border border-gray-200 rounded-full px-4 py-2.5 text-sm focus:outline-none focus:border-red-500 transition-colors"
        />
        <button
          type="submit"
          className="shrink-0 bg-red-600 text-white px-5 py-2.5 rounded-full text-sm font-semibold hover:bg-red-700 transition-colors cursor-pointer"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
```

### `frontend/src/pages/Friends.tsx`

Keep the current Friends layout, requests and Join buttons. Subscribe to `friends:refresh` and reconnect events to trigger the existing authorized HTTP fetch immediately; retain the current 10-second fallback poll.

Complete final file:

```tsx
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { socket } from "../socket";
import { api, post, errMsg } from "../api";

interface Presence {
  online: boolean;
  roomCode: string | null;
}
interface Entry {
  id: string; // friendship id
  user: { id: number; username: string };
  presence?: Presence;
}
interface FriendList {
  friends: Entry[];
  incoming: Entry[];
  outgoing: Entry[];
}

export default function Friends() {
  const navigate = useNavigate();
  const [list, setList] = useState<FriendList>({
    friends: [],
    incoming: [],
    outgoing: [],
  });
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");

  // Bumping `reload` fetches the list again.
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const live = { on: true };
    void (async () => {
      try {
        const next = await api<FriendList>("/friends");
        if (live.on) setList(next);
      } catch (err) {
        if (live.on) setError(errMsg(err));
      }
    })();
    return () => {
      live.on = false;
    };
  }, [reload]);

  // Server notifications trigger the existing authorized HTTP list fetch.
  useEffect(() => {
    const refresh = () => {
      setReload((n) => n + 1);
    };
    socket.on("friends:refresh", refresh);
    socket.on("connect", refresh);
    return () => {
      socket.off("friends:refresh", refresh);
      socket.off("connect", refresh);
    };
  }, []);

  // Keep the existing 10-second refresh as fallback for friendship-list changes
  // and missed notifications; online/room changes also refresh immediately.
  useEffect(() => {
    const timer = setInterval(() => {
      setReload((n) => n + 1);
    }, 10000);
    return () => {
      clearInterval(timer);
    };
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      setReload((n) => n + 1);
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const primary =
    "rounded-full bg-gray-900 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-gray-700 dark:bg-slate-800 dark:hover:bg-slate-700";
  const secondary =
    "rounded-full border border-gray-300 px-4 py-1.5 text-xs font-semibold text-gray-600 transition hover:border-red-500 hover:text-red-600 dark:border-slate-700 dark:text-gray-300 dark:hover:border-red-500 dark:hover:text-red-400";

  const badge = (p?: Presence) => {
    if (!p) return null;
    const [label, classes] = p.roomCode
      ? ["In a room", "bg-red-500/10 text-red-600 dark:text-red-400"]
      : p.online
        ? ["Online", "bg-sky-500/10 text-sky-700 dark:text-sky-400"]
        : [
            "Offline",
            "bg-gray-200/70 text-gray-600 dark:bg-slate-800 dark:text-gray-400",
          ];
    return (
      <span
        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${classes}`}
      >
        {label}
      </span>
    );
  };

  const row = (e: Entry, actions: React.ReactNode) => (
    <li
      key={e.id}
      className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
    >
      <div className="flex items-center gap-4">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gray-900 text-sm font-bold text-white dark:bg-slate-700">
          {e.user.username.slice(0, 2).toUpperCase()}
        </div>
        <div className="flex items-center gap-2.5">
          <span className="font-semibold text-gray-900 dark:text-white">
            {e.user.username}
          </span>
          {badge(e.presence)}
        </div>
      </div>
      <div className="flex items-center gap-2">{actions}</div>
    </li>
  );

  const remove = (e: Entry, label: string) => (
    <button
      type="button"
      className={secondary}
      onClick={() =>
        void run(() => api(`/friends/${e.id}`, { method: "DELETE" }))
      }
    >
      {label}
    </button>
  );

  const section = (title: string, rows: React.ReactNode[], empty: string) => (
    <section>
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
        {title}
      </h2>
      {rows.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-300 p-10 text-center dark:border-slate-800">
          <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
            {empty}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-gray-200/80 rounded-3xl border border-gray-200/80 bg-white/90 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/90">
          {rows}
        </ul>
      )}
    </section>
  );

  return (
    <section className="mx-auto w-full max-w-4xl space-y-8 px-6 py-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
            Friends
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {list.friends.length}{" "}
            {list.friends.length === 1 ? "friend" : "friends"} in your focus
            circle
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => post("/friends", { username }));
            setUsername("");
          }}
          className="flex items-center gap-2"
        >
          <input
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
            }}
            placeholder="Add by username"
            className="w-44 rounded-full border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="rounded-full bg-gray-900 px-5 py-2 text-xs font-semibold text-white transition hover:bg-gray-700 dark:bg-red-600 dark:hover:bg-red-500"
          >
            Add friend
          </button>
        </form>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      {list.incoming.length > 0 &&
        section(
          "Requests for you",
          list.incoming.map((e) =>
            row(
              e,
              <>
                <button
                  type="button"
                  className={primary}
                  onClick={() =>
                    void run(() => post(`/friends/${e.id}/accept`))
                  }
                >
                  Accept
                </button>
                {remove(e, "Decline")}
              </>,
            ),
          ),
          "",
        )}

      {list.outgoing.length > 0 &&
        section(
          "Sent",
          list.outgoing.map((e) => row(e, remove(e, "Cancel"))),
          "",
        )}

      {section(
        "Your friends",
        list.friends.map((e) =>
          row(
            e,
            <>
              {e.presence?.roomCode && (
                <button
                  type="button"
                  className={primary}
                  onClick={() =>
                    void navigate(`/room/${e.presence?.roomCode ?? ""}`)
                  }
                >
                  Join room
                </button>
              )}
              {remove(e, "Remove")}
            </>,
          ),
        ),
        "No friends yet. Add one by username.",
      )}
    </section>
  );
}
```

## 7. Rock paper scissors inside Games

The frontend RPS rules/score helper and its test are retained from main. The hook subscribes to the shared socket. Server names come from the authenticated identity, including guest display names; there is no separate player-name input or localStorage identity. The RPS component is added to your existing GameView/Menu; `Games.tsx` does not change.

**Database statistics on game completion — confirmed.** The server handler already shown in section 4 awaits `recordMatch` from the existing `backend/src/stats/stats.service.ts` before emitting `rps:result`. Keep that call in the common match-resolution path so each completed decisive round updates both registered players exactly once, regardless of how many tabs they have. The service uses authenticated winner/loser user IDs to increment their `UserStat` totals inside one transaction. A registered winner playing a guest gains one win; a registered loser playing a guest gains one loss. Two guests produce no saved statistics, and a draw leaves both totals unchanged. The same completion rule applies when integrating future minigames.

The RPS component’s “This visit” counter is a separate local display. Lifetime profile statistics come from the database through the existing `GET /api/users/me/stats` endpoint. Confirmed refresh behavior: ActivityBoard fetches these totals when Profile opens or the page is refreshed. An already-open Profile tab does not need live updates; keep its existing fetch-on-mount behavior. If the database transaction fails, report the failure through the existing acknowledgement error path and do not emit a successfully completed game result.

### `frontend/src/lib/rps.ts`

Keep main’s choices, labels and score helper.

Complete final file:

```ts
export const CHOICES = ["rock", "paper", "scissors"] as const;

export type Choice = (typeof CHOICES)[number];
export type Outcome = "win" | "lose" | "draw";

export interface RpsResult {
  yours: Choice;
  theirs: Choice;
  opponentName: string;
  outcome: Outcome;
}

export interface Score {
  wins: number;
  losses: number;
  draws: number;
}

export const EMPTY_SCORE: Score = { wins: 0, losses: 0, draws: 0 };

export const CHOICE_LABEL: Record<Choice, string> = {
  rock: "🪨 Rock",
  paper: "📄 Paper",
  scissors: "✂️ Scissors",
};

export const OUTCOME_LABEL: Record<Outcome, string> = {
  win: "You win!",
  lose: "You lose!",
  draw: "It's a draw!",
};

export function addOutcome(score: Score, outcome: Outcome): Score {
  if (outcome === "win") return { ...score, wins: score.wins + 1 };
  if (outcome === "lose") return { ...score, losses: score.losses + 1 };
  return { ...score, draws: score.draws + 1 };
}
```

### `frontend/src/lib/rps.test.ts`

Keep main’s frontend score test.

Complete final file:

```ts
import { expect, test, describe } from "vitest";
import { EMPTY_SCORE, addOutcome } from "./rps";

describe("addOutcome", () => {
  test("", () => {
    expect(addOutcome(EMPTY_SCORE, "win")).toEqual({
      wins: 1,
      losses: 0,
      draws: 0,
    });
    expect(addOutcome(EMPTY_SCORE, "lose")).toEqual({
      wins: 0,
      losses: 1,
      draws: 0,
    });
    expect(addOutcome(EMPTY_SCORE, "draw")).toEqual({
      wins: 0,
      losses: 0,
      draws: 1,
    });
    expect(EMPTY_SCORE).toEqual({ wins: 0, losses: 0, draws: 0 });
  });
});
```

### `frontend/src/hooks/useRps.ts`

Replace main’s old event payloads with the authenticated choice-only protocol.

Complete final file:

```ts
import { useEffect, useState } from "react";
import { socket } from "../socket";
import { request } from "../roomClient";
import { errMsg } from "../api";
import {
  addOutcome,
  EMPTY_SCORE,
  type Choice,
  type RpsResult,
} from "../lib/rps";
export function useRps() {
  const [waiting, setWaiting] = useState(false);
  const [result, setResult] = useState<RpsResult | null>(null);
  const [score, setScore] = useState(EMPTY_SCORE);
  const [error, setError] = useState("");
  useEffect(() => {
    const received = (value: RpsResult) => {
      setWaiting(false);
      setResult(value);
      setScore((old) => addOutcome(old, value.outcome));
    };
    const pending = () => {
      setWaiting(true);
    };
    const disconnected = () => {
      setWaiting(false);
      setError("Connection lost; pick again after reconnecting");
    };
    socket.on("rps:waiting", pending);
    socket.on("rps:result", received);
    socket.on("disconnect", disconnected);
    return () => {
      socket.off("rps:waiting", pending);
      socket.off("rps:result", received);
      socket.off("disconnect", disconnected);
    };
  }, []);
  const pick = async (choice: Choice) => {
    setError("");
    setResult(null);
    try {
      await request((ack) => socket.emit("rps:pick", choice, ack));
    } catch (err) {
      setWaiting(false);
      setError(errMsg(err));
    }
  };
  return { waiting, result, score, error, pick };
}
```

### `frontend/src/components/RockPaperScissors.tsx`

Complete embedded RPS component, with local visit scores and visible errors.

Complete final file:

```tsx
import { useRps } from "../hooks/useRps";
import { CHOICES, CHOICE_LABEL, OUTCOME_LABEL } from "../lib/rps";
export default function RockPaperScissors() {
  const { waiting, result, score, error, pick } = useRps();
  return (
    <div className="space-y-4 dark:text-white">
      <h4 className="text-lg font-bold">Rock paper scissors</h4>
      <p>Pick against the next participant in this room.</p>
      <div className="flex flex-wrap gap-3 justify-center">
        {CHOICES.map((choice) => (
          <button
            key={choice}
            onClick={() => void pick(choice)}
            className="rounded-full bg-red-600 px-4 py-2 text-white"
          >
            {CHOICE_LABEL[choice]}
          </button>
        ))}
      </div>
      {waiting && (
        <p>Waiting for another player. Pick again to change your choice.</p>
      )}
      {result && (
        <p>
          {OUTCOME_LABEL[result.outcome]} {result.opponentName}:{" "}
          {CHOICE_LABEL[result.theirs]}
        </p>
      )}
      <p>
        This visit: {score.wins} wins, {score.losses} losses, {score.draws}{" "}
        draws.
      </p>
      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}
```

### `frontend/src/components/GameView.tsx`

Render the embedded RPS component while preserving your other placeholders.

Complete final file:

```tsx
import RockPaperScissors from "./RockPaperScissors";
import { motion } from "motion/react";

export default function GameView({ gameType }: { gameType: string }) {
  if (gameType === "rps") return <RockPaperScissors />;
  const gameTitles: Record<string, string> = {
    cookie: "🍪 Cookie Clicker",
    tictactoe: "❌ Tres en Raya",
    connect4: "🔴 Conecta 4",
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col items-center justify-center w-full h-full bg-gray-50/50 rounded-2xl border border-dashed border-gray-200 p-8 text-center"
    >
      <h4 className="text-lg font-bold text-gray-800 capitalize mb-2">
        {gameTitles[gameType]}
      </h4>
      <p className="text-xs text-gray-500 max-w-sm mb-6">
        Espacio reservado para integrar el componente desarrollado por tu
        equipo.
      </p>

      {/*
        {gameType === "tictactoe" && <TicTacToe />}
      */}
    </motion.div>
  );
}
```

### `frontend/src/components/GamesMenu.tsx`

Add one RPS choice to the existing menu.

Complete final file:

```tsx
import { motion, type Variants } from "motion/react";
import { Cookie, TicTacToeIcon, Connect4 } from "./icons/Icons";

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1, delayChildren: 0.1 },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { type: "spring", bounce: 0.2 } },
};

export default function GamesMenu({
  onSelectGame,
}: {
  onSelectGame: (id: string) => void;
}) {
  const games = [
    { id: "rps", name: "Rock Paper Scissors", icon: <span>✊</span> },
    { id: "cookie", name: "Cookie Clicker", icon: <Cookie /> },
    { id: "tictactoe", name: "Tic Tac", icon: <TicTacToeIcon /> },
    { id: "connect4", name: "Conecta 4", icon: <Connect4 /> },
  ];

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      exit={{ opacity: 0, scale: 0.95 }}
      className="flex flex-col lg:flex-row items-center justify-center gap-6 w-full h-full py-8"
    >
      {games.map((game) => (
        <motion.div key={game.id} variants={itemVariants}>
          <button
            onClick={() => {
              onSelectGame(game.id);
            }}
            className="group flex flex-col items-center justify-center gap-3 p-6 w-36 h-36 bg-gray-50 border border-gray-200 hover:border-red-200 rounded-2xl shadow-sm transition-all duration-200 cursor-pointer dark:bg-slate-700 dark:border-slate-900"
          >
            <div className="p-3 bg-red-600 text-red-600 rounded-xl group-hover:scale-110 transition-transform">
              {game.icon}
            </div>
            <span className="text-sm font-semibold text-gray-700 dark:text-white group-hover:text-red-600">
              {game.name}
            </span>
          </button>
        </motion.div>
      ))}
    </motion.div>
  );
}
```

## 8. Infrastructure and README

Keep your database helpers in Makefile, the unprivileged backend container process and the existing Compose database. Bring in main’s build cache, tests and PR template. Both Dockerfiles use `npm ci`; lockfiles must be updated before building.

The database CI job and `test:types` step are removed because you explicitly deleted the suite they ran. This is a coverage reduction, not a claim that database/API integration is tested by Vitest. The current unit tests and the manual real-database checks in section 10 are the remaining validation paths.

### `.gitignore`

Keep your ignore rules and include main’s AGENTS.md rule.

Complete final file:

```text
CLAUDE.md
AGENTS.md
PROMPT.md
.env
node_modules/
dist/
.claude
src/generated
.agents
.windsurf
skills-lock.json
# Database dump from `make db-dump`: holds real accounts, share it by hand
/db/
```

### `backend/.dockerignore`

Keep main’s coverage/log/env exclusions while permitting the committed example env file.

Complete final file:

```text
node_modules
dist
coverage
*.log
.env
.env.*
!.env.example
```

### `frontend/.dockerignore`

Use the same Docker context exclusions.

Complete final file:

```text
node_modules
dist
coverage
*.log
.env
.env.*
!.env.example
```

### `backend/Dockerfile`

Cache npm downloads and retain the node user for the backend runtime.

Complete final file:

```dockerfile
FROM node:24-slim

# Run as the unprivileged "node" user (uid 1000) so files written into the
# bind-mounted source tree, like src/generated, aren't owned by root.
RUN mkdir /app && chown node:node /app
USER node
WORKDIR /app

COPY --chown=node:node package*.json ./
USER root
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
USER node

COPY --chown=node:node . .

EXPOSE 3000

CMD ["npm", "run", "dev"]
```

### `frontend/Dockerfile`

Use the synchronized lockfile and cached npm downloads.

Complete final file:

```dockerfile
FROM node:24-slim

WORKDIR /app

COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host"]
```

### `Makefile`

Keep your database/studio helpers and run unit tests for both packages.

Complete final file:

```makefile
PROJECT      ?= wepomodoro
COMPOSE_FILE ?= ./docker-compose.yml
COMPOSE      := docker compose -p $(PROJECT) -f $(COMPOSE_FILE)

.DEFAULT_GOAL := all

all: build up

# Local database credentials; created once from the example, never committed.
.env:
	cp .env.example .env

build: .env
	$(COMPOSE) build

up: .env
	$(COMPOSE) up -d

down:
	$(COMPOSE) down

clean:
	$(COMPOSE) down --rmi all --remove-orphans

fclean:
	$(COMPOSE) down --rmi all --volumes --remove-orphans

re: fclean all

# Share the database: `make db-dump` writes db/dump.sql (schema and data),
# `make db-load` replaces the database with it. Send the file to a teammate.
db-dump: .env
	@mkdir -p db
	$(COMPOSE) exec -T db sh -c 'pg_dump -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" --clean --if-exists --no-owner --no-privileges' > db/dump.sql
	@echo "Wrote db/dump.sql"

db-load: .env
	@test -s db/dump.sql || { echo "db/dump.sql is missing or empty"; exit 1; }
	$(COMPOSE) up -d --wait db
	$(COMPOSE) stop backend
	@mkdir -p db/backups
	@set -eu; \
		backup=$$(mktemp db/backups/before-load.XXXXXX.sql); \
		$(COMPOSE) exec -T db sh -c 'pg_dump -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" --clean --if-exists --no-owner --no-privileges' > "$$backup"; \
		echo "Saved current database to $$backup"
	$(COMPOSE) exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" --command "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" --file -' < db/dump.sql
	$(COMPOSE) up -d backend

# Prisma Studio, a browser UI for the data: http://localhost:5555 (Ctrl+C stops it).
studio: .env
	$(COMPOSE) up -d db
	@echo "Prisma Studio: http://localhost:5555 (Ctrl+C to stop)"
	$(COMPOSE) run --rm --name studio -p 127.0.0.1:5555:5556 backend sh -c "npx prisma studio --port 5555 --browser none --config prisma7.config.ts > /dev/null 2>&1 & exec node studio-proxy.cjs"

psql: .env
	$(COMPOSE) exec db sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

ci: ci-backend ci-frontend

ci-backend:
	cd backend && npm ci --no-audit --no-fund && npm run lint && npm run format:check && npm run build && npm test

ci-frontend:
	cd frontend && npm ci --no-audit --no-fund && npm run lint && npm run format:check && npm run build && npm test

.PHONY: all build up down clean fclean re db-dump db-load psql studio ci ci-backend ci-frontend
```

### `.github/workflows/ci.yml`

Keep Prisma generation/validation and both lint/format/build jobs; run Vitest in each package.

Complete final file:

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

# Cancel an in-progress run when a newer commit arrives on the same branch/PR
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  backend:
    name: Backend checks
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    steps:
      - name: Check out code
        uses: actions/checkout@v5

      - name: Set up Node.js
        uses: actions/setup-node@v5
        with:
          node-version: 24
          cache: npm
          cache-dependency-path: backend/package-lock.json

      - name: Install dependencies
        run: npm ci --no-audit --no-fund

      - name: Generate Prisma client
        run: npm run db:generate

      - name: Validate Prisma schema
        run: npm run db:validate

      - name: Lint
        run: npm run lint

      - name: Check formatting
        run: npm run format:check

      - name: Build
        run: npm run build

      - name: Unit tests
        run: npm test

  frontend:
    name: Frontend checks
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: frontend
    steps:
      - name: Check out code
        uses: actions/checkout@v5

      - name: Set up Node.js
        uses: actions/setup-node@v5
        with:
          node-version: 24
          cache: npm
          cache-dependency-path: frontend/package-lock.json

      - name: Install dependencies
        run: npm ci --no-audit --no-fund

      - name: Lint
        run: npm run lint

      - name: Check formatting
        run: npm run format:check

      - name: Build
        run: npm run build

      - name: Unit tests
        run: npm test
```

### `.github/pull_request_template.md`

Keep main’s PR template.

Complete final file:

````markdown
## What does this PR do?
<!-- One or two sentences -->

## Related issue / module
<!-- e.g. Closes #12, or what it covers -->

## How to test
<!-- Steps a teammate can follow to verify it works -->

## Checklist
- [ ] Builds and runs with the project's Docker setup
- [ ] No secrets or `.env` values committed
- [ ] No console errors or TypeScript errors
- [ ] Tested the happy path and at least one failure case
- [ ] Docs/README updated if behavior changed
````

### `README.md`

Keep setup/database instructions, include the teammate added in main and explain the final realtime behavior.

Complete final file:

````markdown
_This project has been created as part of the 42 curriculum by marcolop, igngonza, fdurban-, mamaratr, rcarpio-._

# WePomodoro

## Description

WePomodoro is a web application built for the ft_transcendence project.

WePomodoro combines authenticated study rooms, a shared focus/break timer,
room chat and rock paper scissors during breaks. Registered accounts also have
friends, profiles and study/game statistics; guests can join rooms without an account.

## Instructions

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) with the Compose plugin
- `make`

Environment files (the real ones are git-ignored; the `.env.example` next to each
is committed):

- `.env` (root): the local database credentials. `make` creates it from
  `.env.example` on the first run, so you don't have to.
- `backend/.env`: copy `backend/.env.example` and fill in the email and OAuth
  values you need. `DATABASE_URL` is not set there: Docker Compose points the
  backend at the local `db` container.
- `frontend/.env`: copy `frontend/.env.example`.

### Run the project

From the root of the repository:

```bash
make
```

This builds the images and starts all the services. Then open:

- Frontend: http://localhost:5173
- Backend: http://localhost:3000

Other useful commands:

| Command        | What it does                                            |
| -------------- | ------------------------------------------------------- |
| `make build`   | Build the images                                        |
| `make up`      | Start the services in the background                    |
| `make down`    | Stop the services                                       |
| `make clean`   | Stop the services and remove the images                 |
| `make fclean`  | Same as `clean`, and also remove the volumes            |
| `make re`      | Rebuild everything from scratch                         |
| `make db-dump` | Save the database (schema and data) to `db/dump.sql`    |
| `make db-load` | Replace the database with `db/dump.sql`                 |
| `make psql`    | Open a `psql` shell in the database                     |
| `make studio`  | Browse the data in Prisma Studio, http://localhost:5555 |

### Database

PostgreSQL runs in the `db` container, with its data in the `pgdata` volume, so it
survives `make down`; `make fclean` deletes it. On every start the backend applies
the migrations in `backend/prisma/migrations`, so a fresh database always gets the
full schema.

To give a teammate your data, run `make db-dump` and send them `db/dump.sql`.
They put it in `db/` and run `make db-load`. It contains everything in your
database (including accounts and password hashes), so only share it with the team.

### Realtime rooms and checks

Rooms are in memory on a single backend instance. Codes contain six uppercase letters/digits, excluding I, O, 0 and 1.
Joining accepts lowercase input and ignores surrounding whitespace. Create and join require the same session token as the HTTP API.
Only the creator’s Start studying button starts the shared timer. Participants
joining beforehand wait; later joins do not reset it. If the creator’s last room
connection disappears before starting, allow 15 seconds to rejoin that room,
then close it and return waiting participants to Create. An explicit creator
Leave before starting closes it immediately. Once started, the room continues
without the creator while other participants remain. Durations come from Create Room (25/5 minutes by default). Focus and break are each capped at
60 minutes per phase in both the inputs and server validation; this does not
limit total accumulated study time across cycles.
Each room keeps its latest 100 chat messages in memory and sends them on join
or reload, including messages received while the chat panel is hidden. Room
deletion or a backend restart discards the history; it is not stored in PostgreSQL.
Rock paper scissors is available during breaks;
names and match results are determined by the server.
At the end of every decisive game, the server commits +1 win for the registered
winner and +1 loss for the registered loser in one database transaction before
broadcasting the result. Draws and guests do not gain saved statistics. These
lifetime totals are read from the database when Profile is opened or refreshed.

An identity may connect from multiple tabs/devices and study in one room at a
time. Opening Profile/Friends in another tab does not interrupt studying. All
room tabs share the timer. Joining/creating another room is rejected until all
of that identity’s room tabs leave. Leave applies to the current tab; membership
and focus credit continue while another room tab remains. The final room tab
credits the identity’s non-overlapping focus time once. RPS pairs different
identities and broadcasts each result to all their connected room tabs.
Explicit Leave deletes an empty room immediately; disconnect allows 15 seconds
for reload/reconnect. Guests are deleted 15 seconds after their final socket
disconnect; leaving a room keeps them signed in.
Socket logout/password revocation is checked on each action and at most ten seconds
later for an idle socket. Socket ejection uses the existing notification.
Friends updates online/in-room status while open: accepted friends receive a
socket refresh notification after connection or room membership changes, then
refetch the authorized Friends list. Reconnecting refetches too. The existing
10-second refresh remains as a fallback for list changes and missed events.
Profile statistics still refresh only on opening/reloading Profile.

Run `make ci` for unit tests, lint, formatting and builds. The removed backend
`test/` suite is not run: these checks do not replace database/API integration tests.
For the merge sequence, complete final files and browser checks, see [guide.md](guide.md).
After changing dependencies, run `make build` then
`docker compose -p wepomodoro up -d --renew-anon-volumes` to replace the
node_modules volumes while preserving the named PostgreSQL volume.

## Team Information

<!-- TODO: for each member, their role(s) (PO, PM, Tech Lead, Developer) and a brief description of their responsibilities. -->

| Login    | Role(s) | Responsibilities |
| -------- | ------- | ---------------- |
| marcolop | TODO    | TODO             |
| igngonza | TODO    | TODO             |
| fdurban- | TODO    | TODO             |
| mamaratr | TODO    | TODO             |
| rcarpio- | TODO    | TODO             |

## Project Management

<!-- TODO: how the work is organized (task distribution, meetings), tools used (GitHub Issues, Trello, ...) and communication channels (Discord, Slack, ...). -->

## Technical Stack

- **Frontend:** React, TypeScript, Vite, React Router, Tailwind CSS, Socket.IO client
- **Backend:** Node.js, Express, TypeScript, Socket.IO, Prisma, PostgreSQL
- **Containerization:** Docker, Docker Compose
- **Tooling:** ESLint, Prettier, Vitest

<!-- TODO: database system and why it was chosen, and justification for the major technical choices. -->

## Database Schema

<!-- TODO: diagram or description of the tables/collections, their relationships, and key fields and types. -->

## Features List

<!-- TODO: implemented features, a short description of each, and who worked on them. -->

## Modules

<!-- TODO: chosen modules (Major = 2 pts, Minor = 1 pt), point total (14 minimum), justification, how each was implemented and who worked on it. -->

## Individual Contributions

<!-- TODO: what each member contributed, and the challenges faced and how they were overcome. -->

## Resources

<!-- TODO: add the references actually used. -->

- [React documentation](https://react.dev)
- [Vite documentation](https://vite.dev)
- [React Router documentation](https://reactrouter.com)
- [Tailwind CSS documentation](https://tailwindcss.com/docs)
- [Express documentation](https://expressjs.com)
- [Docker Compose documentation](https://docs.docker.com/compose/)
- [Socket.IO documentation](https://socket.io/docs/v4/)
- [Vitest documentation](https://vitest.dev/)

### Use of AI

<!-- TODO: describe for which tasks and which parts of the project AI was used. Be honest and specific. -->
````

## 9. Generate lockfiles, check, and finish the merge

The two generated lockfiles are the only changed files whose complete contents are not pasted above. Their final contents must be generated from the exact manifests in section 3 using npm. The existing resolved lockfiles from your branch remain the starting point, preserving your dependency versions where compatible. These commands update them; `npm ci` alone cannot update a lockfile.

From the repository root:

```bash
(cd backend && npm install --no-audit --no-fund)
(cd frontend && npm install --no-audit --no-fund)
```

Then run the required checks against the actual merged tree:

```bash
(cd backend && npm run db:generate && npm run db:validate && npm run lint && npm run format:check && npm run build && npm test)
(cd frontend && npm run lint && npm run format:check && npm run build && npm test)
git diff --check
git diff --name-only --diff-filter=U
```

For Prisma schema validation outside Compose, set `DATABASE_URL` to your own local PostgreSQL connection string if it is not already configured. Validation/generation do not apply migrations. Do not start a new database or overwrite credentials just to run these checks.

Expected unit counts: backend **12** tests in three source files, frontend **3** tests in two source files. The backend source filter prevents compiled tests being counted twice. Empty unresolved-path output is required. Review all failures before committing; the checks must not be bypassed with `--passWithNoTests`.

If a hand copy needs formatting, run `npm run format` in the relevant package and repeat its checks. All code blocks in this guide are complete; do not retain conflict markers or append them to old files.

After section 10’s browser checks pass:

```bash
git add .github .gitignore Makefile README.md backend frontend guide.md
git diff --cached --stat
git diff --cached --check
git status
git commit -m "Merge main realtime rooms and RPS into integration UI"
git log -1 --format='%h %p %s'
git merge-base --is-ancestor fa8902fc1480c91d8573445848716c2607e1420d HEAD
```

The final commit must have two parents, and the ancestor check must exit 0. This preserves the actual merge from main instead of just copying its files. The local failsafe stays at `f93e53b`. No push command is included: review your diff and branch destinations before publishing either branch.

To abandon an in-progress merge, `git merge --abort` returns to the pre-merge state. Save any manual work made during the merge before aborting if you want to keep it. The failsafe can always be inspected without modifying the checkout.

## 10. Run with Docker and check in browsers

Rebuild and replace the anonymous node_modules volumes so the containers receive the changed dependencies. Preserve the named PostgreSQL volume:

```bash
make build
docker compose -p wepomodoro up -d --renew-anon-volumes
docker compose -p wepomodoro logs --tail=100 backend frontend
```

Do not use `make re` for this update: its `fclean` prerequisite removes the database volume. The existing Compose backend command applies pending Prisma migrations; this guide introduces no new migration.

Use two independent browser sessions with **different identities** for multiplayer tests. Also open multiple tabs/devices for the same account to check shared membership; those connections must coexist.

1. **Authentication regression.** Register and confirm a user; log in/out; sign in as a guest. Check password change, 2FA and OAuth through your existing setup. These flows remain your existing HTTP implementation.
2. **Create and codes.** Create a room with 1-minute focus and 1-minute break for a short test. Check that the generated code has exactly six uppercase characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. Copy it and join from a second identity. The same code in lowercase must join the same room and display uppercase; room lookup must ignore surrounding whitespace. Codes containing I, O, 0 or 1, or the wrong number of characters, must be rejected. Check that 60-minute focus is allowed, its + button stops at 60 and typing a larger value is clamped. A raw socket request with focusSeconds 3601 or more must be rejected. Zero or fractional seconds must fail server validation. Check the same 60-minute input cap for breaks. A raw socket request with breakSeconds 3601 or more must also be rejected; 3600 seconds must be accepted for either phase.
3. **Start, creator abandonment and synchronization.** Create the room and join from a second identity before the creator presses Start studying: the joiner must see a waiting message. Disconnect the creator’s final room tab and keep a joiner connected: after 15 seconds the waiting room must close, all waiting room tabs must return to Create, and the old code must fail. Repeat, but rejoin as the creator within 15 seconds: closure must be cancelled and the creator can still start. Closing one creator tab while another remains in that room must not close it. An explicit creator Leave before starting closes the waiting room immediately. After a successful start, creator departure must not close the room while others remain. A start event from a joiner must be rejected by the server. Press Start studying on the creator’s code card: both participants begin together. Wait, then join with another identity: its phase/time should match within network/display latency. Leaving/rejoining must not restart it. Change the local clock before joining to check the initial server offset. This implementation does not continuously compensate for later system-clock jumps.
4. **Break boundary.** After one minute both show the existing break layout. After another minute both return to focus. Refresh within 15 seconds and check that the room/timer survives without resetting, including when you are its only participant.
5. **Chat.** During a break send from both identities. Each sees the other’s real account/guest name; clients cannot supply arbitrary sender names. Try blank text and 501 characters. Reload within the reconnect grace or join from a new participant: restore the room’s latest messages. Go through focus and return to break: previous messages must remain visible, including any messages received while Chat was hidden. Send more than 100 messages: retain only the latest 100 in order, without duplicate message IDs, and check that receiving chat does not shift the timer. Join a different room: history must not leak between rooms. Delete the original room: its history disappears with it. Restart the backend: all room history is gone. Nothing is written to PostgreSQL.
6. **RPS and saved statistics.** Open RPS through Games in two registered sessions. Record each player’s current totals from Profile or `GET /api/users/me/stats`. Complete a decisive round: after the result, refetch both totals and verify that only the winner’s wins and loser’s losses increased, each by exactly 1. Reverse the winner for another round and repeat. Draw: both saved totals stay unchanged. Registered player against a guest: update only the registered player’s appropriate counter. Two guests: no statistics rows are created for them. Repeat with multiple tabs per account: persist each result once. Refresh Profile or reload the app to verify the totals came from the database and survive the room being deleted. Check result/opponent names in each session. A stale pick from an earlier break must not automatically match in a later break.
7. **Membership.** Leave with one identity while the other stays; the remaining timer continues. Leave with the last identity; joining that code now fails. Create again and navigate to Profile/Friends rather than pressing Leave: the route cleanup must still remove room membership.
8. **Focus statistics.** A registered user sits through part of a focus phase, a break, then leaves. Refresh Profile: focusedSeconds should increase only for the connected focus portion, rounded down to whole seconds. Repeat with the room tab in the background: connected focus time still counts. Open two room tabs for that account and close one: credit continues once through the other. Disconnect the final room tab for part of the 15-second grace period and reconnect: that disconnected interval must not count. Waiting before the creator starts, breaks and guest participation must not add study time. Repeat via closing the final room tab.
9. **Guest grace.** Reload a guest tab within 15 seconds and keep the same session. Close it and inspect Administration after the grace period: the GuestSession must be gone. An explicit room Leave should instead return the still-signed-in guest to Create.
10. **Live Friends presence.** With two accepted friends, keep Friends open in one account. Connect/disconnect the other account and join/leave a room: the badge and Join room button must update without manually reloading or waiting for the fallback poll. Close one of several tabs: the account stays online while another is connected. Leave one of several room tabs: keep the room code until the final room tab leaves. After reconnecting the viewing socket, refetch the latest list. A third, unrelated account must not receive `friends:refresh` notifications for those changes. Delete an online friend’s account: the former friend’s list must refresh even though the friendship rows were deleted before ejection. Keep the existing 10-second poll to recover missed notifications and reflect other friendship-list changes.
11. **Ejection and revocation.** Delete an active guest/user from Administration: their socket receives ejected and the existing notice appears. HTTP logout/password revocation must also invalidate the socket on its next action or within ten seconds while idle.
12. **Multiple tabs.** Open Profile/Friends for the same account in another tab: its existing room keeps running. Join that same room from a second tab/device: both show the same phase/time. Try joining a different room and creating another while still in the first: both must be rejected. Leave/close one room tab: the other remains a participant and no duplicate study credit is saved. Leave the final room tab: one combined focus credit is saved. Only after all room tabs have left may the account join another room. Pick RPS from two tabs of the same account: they must remain one waiting player and cannot generate a match against each other. Match against a second account: deliver the result to all of each player’s connected room tabs and persist the result once. Admin ejection must close every connection for the deleted identity.
13. **Network and restart.** Disconnect/reconnect within 15 seconds: automatic rejoin resumes the same room. Reconnect after the empty room has expired: show Room not found and a way back. Restart the backend: old codes no longer work, and both clients must handle that failure.
14. **Small screens.** Check the focus timer, break Games menu, RPS, chat input and Leave control at a narrow width, with light/dark mode. The styled components are retained, but this needs a real browser check.

## 11. What was checked while writing this guide

These results belong to the isolated proposed files, **not an implementation already applied to your branch**:

| Check | Result |
| --- | --- |
| Backend Prisma generation, TypeScript build, ESLint, Prettier | Passed in the temporary copy. |
| Backend source Vitest suite | 12 passing tests across rooms (including bounded/isolated history snapshots), identity membership and RPS. |
| Frontend TypeScript/Vite build, ESLint, Prettier | Passed in the temporary copy. Vite reports a non-fatal bundle-size warning. |
| Frontend Vitest suite | 3 passing tests across timer and RPS score. |
| Localhost socket smoke check | Passed with two users, multiple connections for each account and one guest using an in-memory mocked database: invalid auth, six-character/lowercase codes, creator-only/idempotent start, concurrent tabs, Profile coexistence, same-room restriction, trusted chat sender, break-only RPS, no self matches, shared RPS results, one focus-credit call, guest exclusion, presence and ejection across all tabs. |
| Waiting-room cleanup socket check | Passed on localhost with a mocked database and real 15-second timers: a waiting room with other participants closes after creator disconnect, creator rejoin cancels cleanup, explicit creator Leave before start closes immediately, and started rooms continue without the creator. Browser navigation on `room:closed` is type/lint checked and still needs the manual browser check. |
| Friends presence socket check | Passed on localhost with a mocked friendship database: accepted-friend-only refresh notifications reach all of a friend’s tabs for online/join/leave/offline changes; multiple tabs retain the correct aggregate presence; account deletion still refreshes prior friends after cascading friendship removal. The real browser refetch/render path remains a section 10 manual check. |
| Actual PostgreSQL persistence, migration execution, browser rendering, Docker image builds, email/OAuth | Not run for this guide. Follow section 10 against your real setup. |
| Proposed lockfile installation / npm ci from those lockfiles | Not run in the temporary copy. It reused the existing installed tools and fetched socket.io-client into a separate temporary directory. Regenerate and verify the actual locks in section 9. |

The code provides in-memory room state, not crash-safe delivery of statistics: a database failure is logged and a process crash can lose uncredited time. The socket smoke check does not establish production reliability or restore the API/database integration coverage removed in your commit. Sub-second focus remainders are discarded when an identity’s last room connection leaves. The server serializes in-memory mutations through one queue; this is intended for the single-process project setup, not a multi-server deployment. Chat history is limited to 100 messages per in-memory room and is lost on room deletion or backend restart; local RPS scores remain scoped to component visits. These are the practical limits of this proposed integration.

## 12. Confirmed decision log

This records the choices confirmed during the walkthrough. They describe the intended integration; the application changes are still only documented in this guide. Keep this final section updated as further choices are confirmed.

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

### Review status

All choices raised during this walkthrough are now confirmed and recorded above. The guide contains the proposed final files and verification steps; the integration itself has not been applied.

The planned HTTPS migration remains a separate deployment task. Same-origin Socket.IO supports it; no certificates or reverse proxy have been deployed by this guide.
