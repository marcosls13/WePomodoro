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

The frontend reads no environment variables, so it has no `.env`.

### Run the project

From the root of the repository:

```bash
make
```

This builds the images and starts all the services. Then open:

- App (HTTPS, self-signed certificate: accept the browser warning): https://localhost:5173
- Backend API: https://localhost:5173/api (the backend port is not published)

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

### Username protection

Registered usernames retain their unique database constraint. New guest sessions
reject names already used by registered users or active guests, ignoring case
and surrounding whitespace. Concurrent guest-name claims are serialized; a name
becomes available again when its guest session ends or expires.

The 42 API reserves student logins for 42 OAuth. Set the FORTY_TWO_CLIENT_ID and
FORTY_TWO_CLIENT_SECRET pair in backend/.env. An uncached lookup failure or missing
configuration returns 503 for name claims requiring verification. Existing
registered logins remain usable during an outage. Valid cached answers retain
the existing ten-minute lifetime.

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
Minigames are available during breaks. Choosing a game shows the players in the
room; challenging one sends them an invitation (it expires after 30 seconds)
that they accept or decline, and the inviter is told if it was declined. While
invited, inviting or playing, a player cannot send or receive other
invitations until the match ends: by leaving it, by the other player leaving
the room, or when the break ends. Rock paper scissors rounds continue until a
player leaves; names and results are determined by the server. Reloading the
page during a match keeps it (with its score and the current round) for the same
15 seconds a room is kept; the player's other half sees "not connected" meanwhile,
and the match ends only if they do not return.
At the end of every decisive game, the server commits +1 win for the registered
winner and +1 loss for the registered loser in one database transaction before
broadcasting the result. Draws and guests do not gain saved statistics. These
lifetime totals are read from the database when Profile is opened or refreshed.

An identity may connect from multiple tabs/devices and study in one room at a
time. Opening Profile/Friends in another tab does not interrupt studying. All
room tabs share the timer. Joining/creating another room is rejected until all
of that identity’s room tabs leave. Leave applies to the current tab; membership
and focus credit continue while another room tab remains. The final room tab
credits the identity’s non-overlapping focus time once. A match is between
two different identities and each state or result is sent to all their
connected room tabs.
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

Run `make ci` for unit tests, lint, formatting and builds. The database-backed
tests (auth, OAuth, API keys) run separately with `npm run test:db:up`, then
`npm run test:db`, then `npm run test:db:down`, from `backend/`. Full API and
data-model documentation is in [backend/docs/backend.md](backend/docs/backend.md).
After changing dependencies, run `make` to rebuild the images and start the
services. `make up` renews anonymous node_modules volumes when containers are
recreated, preserving the named PostgreSQL volume.

## Team Information

| Login    | Role(s)         | Responsibilities                                                                                                                                               |
| -------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| marcolop | Product Owner   | Defines the product vision and the features, prioritizes the backlog (GitHub Issues), reviews pull requests and validates that delivered work meets the goals. |
| fdurban- | Project Manager | Organizes the work and deadlines, distributes tasks, runs the team meetings and tracks progress.                                                               |
| mamaratr | Tech Lead       | Decides the architecture and the technical stack and keeps the code quality and conventions consistent.                                                        |
| igngonza | Developer       | Implements features and fixes, writes tests and documents the code.                                                                                            |
| rcarpio- | Developer       | Implements features and fixes, writes tests and documents the code.                                                                                            |

## Project Management

- **Task organization:** every piece of work starts as a GitHub Issue, is built
  on its own branch (`feat/…`, `fix/…`, `docs/…`) and lands in `main` through a
  pull request that another member reviews. Issues #8 to #32 track the work so far.
- **Quality gate:** a GitHub Actions workflow (`.github/workflows/ci.yml`) runs
  lint, formatting, build and tests for the backend and the frontend on every pull request.
- **Meetings and communication:** <!-- TODO: how often the team meets and the channel used (Discord, Slack, ...). -->

## Technical Stack

- **Frontend:** React, TypeScript, Vite, React Router, Tailwind CSS, Zustand, Socket.IO client
- **Backend:** Node.js, Express, TypeScript, Socket.IO, Prisma, PostgreSQL
- **Containerization:** Docker, Docker Compose (one command: `make`)
- **Tooling:** ESLint, Prettier, Vitest, GitHub Actions

**Why these choices**

- **PostgreSQL:** the data is relational (accounts, friendships, sessions) and
  needs strict constraints and transactions, for example saving a game result for
  both players at once. Prisma gives a typed schema and versioned migrations.
- **Express + Socket.IO:** a small, well-known framework, and Socket.IO adds
  rooms, reconnection and fallbacks for the realtime timer, chat and games.
- **React + Vite + Tailwind:** a component model fits the many small screens
  (timer, chat, games), Vite gives fast reloads in Docker, and Tailwind keeps the styling consistent.
- **Rooms in memory:** rooms are short-lived, so they are not stored in the
  database. The tradeoff is that a backend restart closes them.
- **HTTPS:** the Vite dev server serves the app over HTTPS with a self-signed
  certificate and proxies `/api` and `/socket.io` to the backend. The backend
  port is not published, so every outside connection is HTTPS and only traffic
  between containers is plain HTTP.

## Database Schema

PostgreSQL, managed with Prisma (`backend/prisma/schema.prisma`; migrations in
`backend/prisma/migrations`). Passwords are salted scrypt hashes, and session,
API-key and email tokens are stored only as SHA-256 hashes.

```mermaid
erDiagram
  User ||--o| UserAvatar : has
  User ||--o| UserStat : has
  User ||--o{ AuthSession : "logs in with"
  User ||--o{ ApiKey : owns
  User ||--o{ OAuthAccount : "links to"
  User ||--o{ EmailToken : receives
  User ||--o{ LoginChallenge : "2FA attempts"
  User ||--o{ Friendship : "requests / receives"
```

| Table | Key fields | Purpose |
| --- | --- | --- |
| `User` | `id`, unique `email` and `username`, `passwordHash?`, `emailVerifiedAt?`, `twoFactorEnabledAt?`, `role` (`USER` / `ADMIN`) | Registered accounts |
| `UserAvatar` | `userId`, `contentType`, `data` (PNG/JPEG/WebP, up to 512 KB) | Profile picture stored in the database |
| `UserStat` | `userId`, `focusedSeconds`, `wins`, `losses` | Lifetime study time and minigame results |
| `AuthSession` | `tokenHash`, `expiresAt`, `userId` | One login (7 days) |
| `GuestSession` | `displayName`, `tokenHash`, `expiresAt` | Guests that join rooms without an account |
| `ApiKey` | `keyHash`, `name`, `lastUsedAt?`, `userId` | Script credentials (`X-API-Key`) |
| `Friendship` | `requesterId`, `addresseeId`, `status` (`PENDING` / `ACCEPTED`) | Friend requests and friends |
| `OAuthAccount`, `OAuthCode` | provider (`GOOGLE`, `GITHUB`, `FORTY_TWO`), provider user id | Sign-in with an external provider |
| `EmailToken`, `LoginChallenge`, `PendingSignup` | hashed code, `expiresAt`, attempt counters | Email verification, password reset, 2FA and signup codes |

Rooms, chat history and games are not stored. The full field-by-field reference is in
[backend/docs/backend.md](backend/docs/backend.md#4-data-model).

## Features List

| Feature | What it does |
| --- | --- |
| Pomodoro rooms | Create a room with a 6-character code; everyone in it shares one focus/break timer. Durations are set at creation (25/5 by default, 60 minutes at most). |
| Room chat | Live chat in the room; the last 100 messages are kept in memory and sent on join. |
| Minigames during breaks | Rock paper scissors and Tic Tac Toe between two room members by invitation, plus a single-player Cookie Clicker. The server decides every result and saves wins and losses. |
| Accounts | Sign up with email and password, with an emailed confirmation code; sign in, sign out, reset a forgotten password. |
| Sign in with Google, GitHub or 42 | OAuth 2.0; 42 logins are reserved to 42 accounts. |
| Two-factor authentication | Optional emailed code at login. |
| Guests | Join a room with just a display name, without an account. |
| Profile | Edit username, email and password; upload an avatar (a default is shown otherwise); study time and game statistics; delete the account. |
| Friends | Send, accept and remove requests; see who is online and in which room, and join them. |
| Administration | Admins list, create, edit and delete users and guests, and reset a user's 2FA. |
| API keys | Create, list and revoke keys to call the API from scripts (see below). |
| Privacy Policy and Terms of Service | Linked from the footer. |
| Safety | Input validation on both sides, rate limits on login, signup and API keys, HTTPS-only access. |

Who built what is in [Individual Contributions](#individual-contributions).

## Modules

14 points are required. We claim **19**.

| Category | Module | Type | Pts | How it is implemented |
| --- | --- | --- | --- | --- |
| Web | Frontend and backend frameworks | Major | 2 | React (frontend) and Express (backend) |
| Web | Real-time features with WebSockets | Major | 2 | Socket.IO: shared timer, room chat, invitations, games, friends presence, reconnection within 15 seconds |
| Web | Users interact with each other | Major | 2 | Room chat, profile pages and a friends system. There are no private direct messages. |
| Web | Public API | Major | 2 | `/api` with a per-user `X-API-Key`, rate limiting (60 requests/minute per key), documentation and endpoints for GET, POST, PUT and DELETE |
| Web | ORM | Minor | 1 | Prisma |
| User management | Standard user management | Major | 2 | Edit profile, avatar upload with a default, friends with online status, profile page |
| User management | Advanced permissions | Major | 2 | `USER` and `ADMIN` roles, admin CRUD on users and guests, admin-only views and routes |
| User management | OAuth 2.0 | Minor | 1 | Google, GitHub and 42 |
| User management | Two-factor authentication | Minor | 1 | Emailed one-time code at login, turned on and off from Profile |
| Gaming | Complete web game | Major | 2 | Rock paper scissors and Tic Tac Toe, live, with clear win/loss rules |
| Gaming | Remote players | Major | 2 | Two players on different computers; the server keeps a match for 15 seconds after a disconnect so a reload resumes it |
| | **Total** | | **19** | |

**API keys.** Create one in Profile, under Security. Send it as a header:

```bash
curl -k -H "X-API-Key: wp_..." https://localhost:5173/api/friends
```

A key acts as its owner on every route except login, admin, key management and
account changes (`PATCH` / `DELETE /api/users/me`). Details are in
[backend/docs/backend.md](backend/docs/backend.md#32c-api-keys).

## Individual Contributions

Based on the Git history and the pull requests.

| Member | Contributions |
| --- | --- |
| marcolop | Pomodoro timer page and the synced rooms with break chat; Docker build cache; product backlog and pull request reviews. |
| fdurban- | Frontend base: layouts, routing, protected routes, Zustand auth store, the friends page, email confirmation, the first timer and its focus/break transitions. |
| mamaratr | Backend and integration: the API, auth (email confirmation, OAuth, two-factor, guests, password reset), roles and admin, friends, avatars, statistics, rate limiting, connecting frontend and backend, the Cookie Clicker minigame, the games lobby, HTTPS-only access and API keys. |
| igngonza | Rock paper scissors between room members; the CI workflow for lint, format and build. |
| rcarpio- | Tic Tac Toe (issue #22), Privacy Policy and Terms of Service pages, the room time inputs fix, and the README roles. |

<!-- TODO: add the challenges the team faced and how they were overcome. -->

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

We used AI assistants (Claude Code) as a helper and reviewed what they produced
before merging it.

- **Docker and HTTPS:** diagnosing the backend crash caused by a half-written Prisma client, and moving the app to HTTPS-only access.
- **API keys:** the design review, then drafting the schema, service, routes, tests, panel and docs, which we checked by running the tests and trying it by hand.
- **Documentation:** drafting and updating README and backend documentation, and checking the subject's module requirements against the code.

<!-- TODO: each member adds the tasks where they used AI (and where they did not). -->
