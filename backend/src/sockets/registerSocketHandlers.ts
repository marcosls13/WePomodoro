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
