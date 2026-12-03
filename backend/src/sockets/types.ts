import type { DefaultEventsMap, Server, Socket } from "socket.io";
import type { Actor } from "../api/common.js";
import type { Room } from "../rooms/rooms.js";
import type { Score, Status } from "../games/lobby.js";
import type { Outcome } from "../rps/rps.js";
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
export interface GamePlayer {
  id: string; // opaque, valid while the player stays in the room
  name: string;
  status: Status;
  you: boolean;
}
export interface GameStarted {
  game: string;
  opponent: string;
  view: unknown;
  score: Score;
}
export interface GameState {
  game: string;
  view: unknown;
  score: Score;
  outcome: Outcome | null; // set when this move finished a game or round
}
export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };
export type Ack = (reply: Reply<RoomState | null>) => void;
export interface ClientEvents {
  "room:create": (settings: unknown, ack: Ack) => void;
  "room:join": (code: unknown, ack: Ack) => void;
  "room:leave": (ack: Ack) => void;
  "room:start": (ack: Ack) => void;
  "chat:message": (text: unknown, ack: Ack) => void;
  "game:sync": (ack: Ack) => void;
  "game:invite": (game: unknown, playerId: unknown, ack: Ack) => void;
  "game:respond": (inviteId: unknown, accept: unknown, ack: Ack) => void;
  "game:move": (move: unknown, ack: Ack) => void;
  "game:leave": (ack: Ack) => void;
}
export interface ServerEvents {
  "friends:refresh": () => void;
  "room:closed": (message: { code: string; reason: string }) => void;
  "timer:state": (state: RoomState) => void;
  "chat:message": (message: ChatMessage) => void;
  "game:players": (players: GamePlayer[]) => void;
  "game:invited": (invite: {
    inviteId: string;
    game: string;
    from: string;
  }) => void;
  "game:invite-cancelled": (inviteId: string) => void;
  "game:invite-ended": (end: {
    reason: "declined" | "expired" | "unavailable";
    name: string;
  }) => void;
  "game:started": (started: GameStarted) => void;
  "game:state": (state: GameState) => void;
  "game:ended": (end: {
    reason: "opponent-left" | "you-left";
    name: string;
  }) => void;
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
