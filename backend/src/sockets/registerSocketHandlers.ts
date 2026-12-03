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
import { games } from "../games/index.js";
import { GameLobby, type Invite } from "../games/lobby.js";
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
  const lobby = new GameLobby(games);
  const inviteTimers = new Set<ReturnType<typeof setTimeout>>();
  // A reload closes the socket first: keep the player's match for the same
  // 15 seconds the room is kept, and drop it only if they do not come back.
  const gameDrops = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; room: Room }
  >();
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
  const nameOf = (key: string, room: Room) =>
    roomSockets(key, room)[0]?.data.name ?? "A player";
  // Identity keys are "u:<id>" for accounts and "g:<session>" for guests.
  const userIdOf = (key: string) =>
    key.startsWith("u:") ? Number(key.slice(2)) : null;
  // Everyone in the room gets the player list, with their own entry marked.
  function broadcastPlayers(room: Room) {
    if (stopping) return;
    const at = now();
    const keys = participants.playersIn(room);
    const list = keys.map((key) => ({
      key,
      id: lobby.publicId(key),
      name: nameOf(key, room),
      status: lobby.statusOf(key, at),
    }));
    for (const key of keys) {
      const players = list.map(({ key: other, ...player }) => ({
        ...player,
        you: other === key,
      }));
      for (const tab of roomSockets(key, room))
        tab.emit("game:players", players);
    }
  }
  // Tell the inviters of timed-out invitations and close the invitees' popups.
  function expireInvites() {
    for (const invite of lobby.sweep(now())) {
      for (const tab of roomSockets(invite.from, invite.room))
        tab.emit("game:invite-ended", {
          reason: "expired",
          name: nameOf(invite.to, invite.room),
        });
      for (const tab of roomSockets(invite.to, invite.room))
        tab.emit("game:invite-cancelled", invite.id);
      broadcastPlayers(invite.room);
    }
  }
  function scheduleInviteExpiry(invite: Invite) {
    const timer = setTimeout(
      () => {
        inviteTimers.delete(timer);
        enqueue(() => {
          expireInvites();
          return Promise.resolve();
        });
      },
      Math.max(0, invite.expiresAt - now()) + 5,
    );
    inviteTimers.add(timer);
  }
  // The identity left the room: end its invitations and match, tell the others.
  function dropGame(key: string, room: Room, name: string) {
    const { invites, match } = lobby.dropPlayer(key);
    for (const invite of invites) {
      if (invite.from === key)
        for (const tab of roomSockets(invite.to, room))
          tab.emit("game:invite-cancelled", invite.id);
      else
        for (const tab of roomSockets(invite.from, room))
          tab.emit("game:invite-ended", { reason: "unavailable", name });
    }
    if (match)
      for (const tab of roomSockets(lobby.opponentOf(match, key), room))
        tab.emit("game:ended", { reason: "opponent-left", name });
    broadcastPlayers(room);
  }
  function scheduleGameDrop(key: string, room: Room, name: string, at: number) {
    const timer = setTimeout(
      () => {
        gameDrops.delete(key);
        enqueue(() => {
          if (participants.roomOf(key) !== room) dropGame(key, room, name);
          return Promise.resolve();
        });
      },
      Math.max(0, at + 15000 - now()),
    );
    gameDrops.set(key, { timer, room });
  }
  // Back in the same room: the match goes on. In another one: the old match ends.
  function settleGameDrop(key: string, room: Room, name: string) {
    const pending = gameDrops.get(key);
    if (!pending) return;
    clearTimeout(pending.timer);
    gameDrops.delete(key);
    if (pending.room !== room) dropGame(key, pending.room, name);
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
    if (result?.finished) {
      if (grace && !stopping) {
        scheduleGameDrop(key, room, socket.data.name, at);
        broadcastPlayers(room);
      } else dropGame(key, room, socket.data.name);
    }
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
    settleGameDrop(key, room, socket.data.name);
    clearRoomTimer(room.code);
    if (key === room.creatorKey) clearCreatorTimer(room.code);
    socket.data.membership = { room };
    await socket.join(room.code);
    await notifyFriends(socket.data.actor.userId);
    broadcastPlayers(room);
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
    // A reloaded or newly opened tab asks for the current lobby state.
    socket.on("game:sync", (ack) => {
      run(ack, () => {
        const room = requireRoom();
        const at = now();
        broadcastPlayers(room);
        const match = lobby.matchOf(key, at);
        const pending = lobby.pendingFor(key, at);
        if (match)
          socket.emit("game:started", {
            game: match.game,
            opponent: nameOf(lobby.opponentOf(match, key), room),
            view: lobby.viewOf(match, lobby.seatOf(match, key)),
            score: lobby.scoreOf(match, lobby.seatOf(match, key)),
          });
        else if (pending)
          socket.emit("game:invited", {
            inviteId: pending.id,
            game: pending.game,
            from: nameOf(pending.from, room),
          });
        return Promise.resolve(null);
      });
    });
    socket.on("game:invite", (game, playerId, ack) => {
      run(ack, () => {
        const room = requireRoom();
        if (typeof game !== "string" || typeof playerId !== "string")
          throw new ApiError(400, "Invalid invitation");
        const to = lobby.keyFor(playerId);
        if (!to || participants.roomOf(to) !== room)
          throw new ApiError(404, "That player is not in this room");
        const invite = lobby.invite(room, game, key, to, now());
        scheduleInviteExpiry(invite);
        for (const tab of roomSockets(to, room))
          tab.emit("game:invited", {
            inviteId: invite.id,
            game,
            from: socket.data.name,
          });
        broadcastPlayers(room);
        return Promise.resolve(null);
      });
    });
    socket.on("game:respond", (inviteId, accept, ack) => {
      run(ack, () => {
        const room = requireRoom();
        if (typeof inviteId !== "string" || typeof accept !== "boolean")
          throw new ApiError(400, "Invalid answer");
        const answer = lobby.respond(inviteId, key, accept, now());
        // Close the popup in every tab of the invited player.
        for (const tab of roomSockets(key, room))
          tab.emit("game:invite-cancelled", inviteId);
        const { invite, match } = answer;
        if (!match) {
          for (const tab of roomSockets(invite.from, room))
            tab.emit("game:invite-ended", {
              reason: "declined",
              name: socket.data.name,
            });
        } else
          for (const player of match.players)
            for (const tab of roomSockets(player, room))
              tab.emit("game:started", {
                game: match.game,
                opponent: nameOf(lobby.opponentOf(match, player), room),
                view: lobby.viewOf(match, lobby.seatOf(match, player)),
                score: lobby.scoreOf(match, lobby.seatOf(match, player)),
              });
        broadcastPlayers(room);
        return Promise.resolve(null);
      });
    });
    socket.on("game:move", (move, ack) => {
      run(ack, async () => {
        const room = requireRoom();
        const current = lobby.matchOf(key, now());
        if (!current) throw new ApiError(404, "You are not in a match");
        // Do not play against, or record stats for, a removed account.
        const opponent = await validatedOpponent(
          lobby.opponentOf(current, key),
          room,
        );
        if (!opponent)
          throw new ApiError(
            409,
            "Your opponent is not connected right now; try again in a moment",
          );
        if (!socket.connected || socket.data.membership?.room !== room)
          throw new ApiError(409, "Connection closed; move again");
        const { match, result } = lobby.move(key, move, now());
        if (result && result.winner !== null) {
          const winner = userIdOf(match.players[result.winner]);
          const loser = userIdOf(match.players[result.winner === 0 ? 1 : 0]);
          // Guests keep no totals: nothing to save when both are guests.
          if (winner !== null || loser !== null)
            try {
              await recordMatch(ctx, winner, loser);
            } catch (error) {
              // The game goes on; only the saved totals miss this result.
              report(error);
            }
        }
        for (const player of match.players) {
          const seat = lobby.seatOf(match, player);
          const outcome = !result
            ? null
            : result.winner === null
              ? "draw"
              : result.winner === seat
                ? "win"
                : "lose";
          for (const tab of roomSockets(player, room))
            tab.emit("game:state", {
              game: match.game,
              view: lobby.viewOf(match, seat),
              score: lobby.scoreOf(match, seat),
              outcome,
            });
        }
        return null;
      });
    });
    socket.on("game:leave", (ack) => {
      run(ack, () => {
        const room = requireRoom();
        const match = lobby.leaveMatch(key);
        if (match) {
          for (const tab of roomSockets(lobby.opponentOf(match, key), room))
            tab.emit("game:ended", {
              reason: "opponent-left",
              name: socket.data.name,
            });
          for (const tab of roomSockets(key, room))
            tab.emit("game:ended", {
              reason: "you-left",
              name: nameOf(lobby.opponentOf(match, key), room),
            });
          broadcastPlayers(room);
        }
        return Promise.resolve(null);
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
    for (const timer of inviteTimers) clearTimeout(timer);
    for (const { timer } of gameDrops.values()) clearTimeout(timer);
    await new Promise<void>((resolve) => {
      void io.close(() => {
        resolve();
      });
    });
    await queue;
  };
}
