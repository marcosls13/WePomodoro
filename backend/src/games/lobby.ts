import { randomUUID } from "node:crypto";
import { ApiError } from "../api/common.js";
import { breakEndsAt, type Room } from "../rooms/rooms.js";
import type { GameResult, GameRules, Seat } from "./rules.js";

export const INVITE_TTL_MS = 30_000;

export interface Invite {
  id: string;
  game: string;
  room: Room;
  from: string; // identity keys, see keyOf in registerSocketHandlers
  to: string;
  expiresAt: number;
}
export interface Match {
  id: string;
  game: string;
  room: Room;
  players: [string, string]; // seat 0 invited seat 1
  state: unknown;
  wins: [number, number]; // by seat, over every game/round of this match
  draws: number;
  endsAt: number; // the break ends: so does the match
}
export interface Score {
  wins: number;
  losses: number;
  draws: number;
}
export type Status = "available" | "inviting" | "invited" | "playing";

// Invitations and matches between identities, for any game in `games`.
// In memory and single-process, like the rest of the realtime server.
export class GameLobby {
  private readonly invites = new Map<string, Invite>();
  private readonly matches = new Map<string, Match>(); // by player key
  private readonly publicIds = new Map<string, string>();

  constructor(
    private readonly games: Record<string, GameRules>,
    private readonly ttl = INVITE_TTL_MS,
  ) {}

  // Clients get an opaque id per player, never the identity key.
  publicId(key: string): string {
    let id = this.publicIds.get(key);
    if (!id) {
      id = randomUUID();
      this.publicIds.set(key, id);
    }
    return id;
  }

  keyFor(publicId: string): string | undefined {
    for (const [key, id] of this.publicIds) if (id === publicId) return key;
    return undefined;
  }

  statusOf(key: string, now: number): Status {
    if (this.matchOf(key, now)) return "playing";
    for (const invite of this.invites.values()) {
      if (invite.expiresAt <= now) continue;
      if (invite.from === key) return "inviting";
      if (invite.to === key) return "invited";
    }
    return "available";
  }

  matchOf(key: string, now: number): Match | undefined {
    const match = this.matches.get(key);
    if (match && match.endsAt <= now) {
      this.removeMatch(match);
      return undefined;
    }
    return match;
  }

  // The live invitation waiting for this player's answer, if any.
  pendingFor(key: string, now: number): Invite | undefined {
    return [...this.invites.values()].find(
      (invite) => invite.to === key && invite.expiresAt > now,
    );
  }

  seatOf(match: Match, key: string): Seat {
    return match.players[0] === key ? 0 : 1;
  }

  scoreOf(match: Match, seat: Seat): Score {
    return {
      wins: match.wins[seat],
      losses: match.wins[seat === 0 ? 1 : 0],
      draws: match.draws,
    };
  }

  opponentOf(match: Match, key: string): string {
    return match.players[0] === key ? match.players[1] : match.players[0];
  }

  viewOf(match: Match, seat: Seat): unknown {
    return this.rules(match.game).view(match.state, seat);
  }

  invite(
    room: Room,
    game: string,
    from: string,
    to: string,
    now: number,
  ): Invite {
    this.rules(game);
    if (from === to) throw new ApiError(400, "You cannot invite yourself");
    const breakEnd = breakEndsAt(room, now);
    if (breakEnd === null)
      throw new ApiError(409, "Games are available during breaks");
    if (this.statusOf(from, now) !== "available")
      throw new ApiError(409, "Finish your current invitation or match first");
    if (this.statusOf(to, now) !== "available")
      throw new ApiError(409, "That player is busy");
    const invite = {
      id: randomUUID(),
      game,
      room,
      from,
      to,
      expiresAt: Math.min(now + this.ttl, breakEnd),
    };
    this.invites.set(invite.id, invite);
    return invite;
  }

  // Only the invited player may answer. Accepting starts the match.
  respond(
    id: string,
    by: string,
    accept: boolean,
    now: number,
  ): { invite: Invite; match: Match | null } {
    const invite = this.invites.get(id);
    if (invite?.to !== by) throw new ApiError(404, "Invitation not found");
    // An expired one stays until sweep() so its inviter can be told.
    if (invite.expiresAt <= now)
      throw new ApiError(409, "The invitation expired");
    this.invites.delete(id);
    if (!accept) return { invite, match: null };
    const endsAt = breakEndsAt(invite.room, now);
    if (endsAt === null)
      throw new ApiError(409, "Games are available during breaks");
    const match: Match = {
      id: randomUUID(),
      game: invite.game,
      room: invite.room,
      players: [invite.from, invite.to],
      state: this.rules(invite.game).start(),
      wins: [0, 0],
      draws: 0,
      endsAt,
    };
    this.matches.set(invite.from, match);
    this.matches.set(invite.to, match);
    return { invite, match };
  }

  move(
    key: string,
    move: unknown,
    now: number,
  ): { match: Match; seat: Seat; result?: GameResult } {
    const match = this.matchOf(key, now);
    if (!match) throw new ApiError(404, "You are not in a match");
    const seat = this.seatOf(match, key);
    const outcome = this.rules(match.game).move(match.state, seat, move);
    match.state = outcome.state;
    if (outcome.result) {
      if (outcome.result.winner === null) match.draws++;
      else match.wins[outcome.result.winner]++;
    }
    return { match, seat, result: outcome.result };
  }

  leaveMatch(key: string): Match | undefined {
    const match = this.matches.get(key);
    if (match) this.removeMatch(match);
    return match;
  }

  // Removes and returns the invitations that timed out, so the inviters can be told.
  sweep(now: number): Invite[] {
    const expired = [...this.invites.values()].filter(
      (invite) => invite.expiresAt <= now,
    );
    for (const invite of expired) this.invites.delete(invite.id);
    return expired;
  }

  // The player left the room or disconnected: end whatever they were in.
  dropPlayer(key: string): { invites: Invite[]; match?: Match } {
    const invites = [...this.invites.values()].filter(
      (invite) => invite.from === key || invite.to === key,
    );
    for (const invite of invites) this.invites.delete(invite.id);
    const match = this.leaveMatch(key);
    this.publicIds.delete(key);
    return { invites, match };
  }

  private removeMatch(match: Match) {
    for (const key of match.players) this.matches.delete(key);
  }

  private rules(game: string): GameRules {
    const rules = Object.hasOwn(this.games, game)
      ? this.games[game]
      : undefined;
    if (!rules) throw new ApiError(400, "Unknown game");
    return rules;
  }
}
