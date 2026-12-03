import type { Outcome, Score } from "./lib/rps";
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
export type GameStatus = "available" | "inviting" | "invited" | "playing";
export interface GamePlayer {
  id: string; // opaque, valid while the player stays in the room
  name: string;
  status: GameStatus;
  you: boolean;
}
export interface IncomingInvite {
  inviteId: string;
  game: string;
  from: string;
}
export interface InviteEnd {
  reason: "declined" | "expired" | "unavailable";
  name: string;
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
export interface GameEnd {
  reason: "opponent-left" | "you-left";
  name: string;
}
export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };
export type Ack = (reply: Reply<RoomState | null>) => void;
export interface ClientEvents {
  "room:create": (settings: RoomSettings, ack: Ack) => void;
  "room:join": (code: string, ack: Ack) => void;
  "room:leave": (ack: Ack) => void;
  "room:start": (ack: Ack) => void;
  "chat:message": (text: string, ack: Ack) => void;
  "game:sync": (ack: Ack) => void;
  "game:invite": (game: string, playerId: string, ack: Ack) => void;
  "game:respond": (inviteId: string, accept: boolean, ack: Ack) => void;
  "game:move": (move: unknown, ack: Ack) => void;
  "game:leave": (ack: Ack) => void;
}
export interface ServerEvents {
  "friends:refresh": () => void;
  "room:closed": (message: { code: string; reason: string }) => void;
  "timer:state": (state: RoomState) => void;
  "chat:message": (message: ChatMessage) => void;
  "game:players": (players: GamePlayer[]) => void;
  "game:invited": (invite: IncomingInvite) => void;
  "game:invite-cancelled": (inviteId: string) => void;
  "game:invite-ended": (end: InviteEnd) => void;
  "game:started": (started: GameStarted) => void;
  "game:state": (state: GameState) => void;
  "game:ended": (end: GameEnd) => void;
  ejected: () => void;
}
