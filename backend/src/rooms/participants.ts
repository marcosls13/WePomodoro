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

  // One entry per account or guest in the room, however many tabs it has open.
  playersIn(room: Room): string[] {
    return [...this.visits]
      .filter(([, visit]) => visit.room === room)
      .map(([identityKey]) => identityKey);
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
