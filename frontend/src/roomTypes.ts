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
