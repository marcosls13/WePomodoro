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

Run `make ci` for unit tests, lint, formatting and builds. The removed backend
`test/` suite is not run: these checks do not replace database/API integration tests.
For the merge sequence, complete final files and browser checks, see [guide.md](guide.md).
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
