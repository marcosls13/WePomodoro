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
