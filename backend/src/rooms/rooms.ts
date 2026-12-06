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
// When the current break ends (ms timestamp), or null outside a break:
// waiting for the start, or focusing.
export function breakEndsAt(room: Room, now: number): number | null {
  if (room.startedAt === null || now < room.startedAt) return null;
  const { focusSeconds: focus, breakSeconds: rest } = room.settings;
  const cycle = (focus + rest) * 1000;
  const position = (now - room.startedAt) % cycle;
  return position < focus * 1000 ? null : now - position + cycle;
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
