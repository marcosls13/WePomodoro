import { describe, expect, test } from "vitest";
import { createRoom, startRoom } from "../rooms/rooms.js";
import { GameLobby, INVITE_TTL_MS } from "./lobby.js";
import { defineGame } from "./rules.js";

// A trivial game, to show the lobby works for any game: the first move wins.
const firstMoveWins = defineGame<{ moves: number }>({
  start: () => ({ moves: 0 }),
  move: (state, seat) => ({
    state: { moves: state.moves + 1 },
    result: { winner: seat },
  }),
  view: (state) => state,
});

// focus 0-100s, break 100-160s
const BREAK = 110_000;
function setup() {
  const room = createRoom({ focusSeconds: 100, breakSeconds: 60 }, "u:1");
  startRoom(room, 0, "u:1");
  return { room, lobby: new GameLobby({ test: firstMoveWins }) };
}

describe("invitations", () => {
  test("only during a break, to others, for a known game", () => {
    const { room, lobby } = setup();

    expect(() => lobby.invite(room, "test", "u:1", "u:2", 50_000)).toThrow(
      expect.objectContaining({ status: 409 }),
    );
    expect(() => lobby.invite(room, "test", "u:1", "u:1", BREAK)).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => lobby.invite(room, "nope", "u:1", "u:2", BREAK)).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => lobby.invite(room, "__proto__", "u:1", "u:2", BREAK)).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  test("both players become busy until it is answered", () => {
    const { room, lobby } = setup();

    lobby.invite(room, "test", "u:1", "u:2", BREAK);

    expect(lobby.statusOf("u:1", BREAK)).toBe("inviting");
    expect(lobby.statusOf("u:2", BREAK)).toBe("invited");
    expect(lobby.statusOf("u:3", BREAK)).toBe("available");
    // nobody can invite the busy players, and they cannot invite anyone else
    expect(() => lobby.invite(room, "test", "u:3", "u:2", BREAK)).toThrow(
      expect.objectContaining({ status: 409 }),
    );
    expect(() => lobby.invite(room, "test", "u:1", "u:3", BREAK)).toThrow(
      expect.objectContaining({ status: 409 }),
    );
    expect(() => lobby.invite(room, "test", "u:2", "u:3", BREAK)).toThrow(
      expect.objectContaining({ status: 409 }),
    );
  });

  test("declining frees both so a new invite can be sent", () => {
    const { room, lobby } = setup();
    const invite = lobby.invite(room, "test", "u:1", "u:2", BREAK);

    expect(lobby.respond(invite.id, "u:2", false, BREAK)).toEqual({
      invite,
      match: null,
    });

    expect(lobby.statusOf("u:1", BREAK)).toBe("available");
    expect(lobby.statusOf("u:2", BREAK)).toBe("available");
    expect(() => lobby.invite(room, "test", "u:1", "u:3", BREAK)).not.toThrow();
  });

  test("only the invited player can answer", () => {
    const { room, lobby } = setup();
    const invite = lobby.invite(room, "test", "u:1", "u:2", BREAK);

    for (const who of ["u:1", "u:3"])
      expect(() => lobby.respond(invite.id, who, true, BREAK)).toThrow(
        expect.objectContaining({ status: 404 }),
      );
    expect(() => lobby.respond("missing", "u:2", true, BREAK)).toThrow(
      expect.objectContaining({ status: 404 }),
    );
    expect(lobby.statusOf("u:2", BREAK)).toBe("invited");
  });

  test("an invitation expires after the ttl", () => {
    const { room, lobby } = setup();
    const invite = lobby.invite(room, "test", "u:1", "u:2", BREAK);
    const late = BREAK + INVITE_TTL_MS;

    expect(invite.expiresAt).toBe(late);
    expect(lobby.statusOf("u:2", late)).toBe("available");
    expect(() => lobby.respond(invite.id, "u:2", true, late)).toThrow(
      expect.objectContaining({ status: 409 }),
    );
    expect(lobby.statusOf("u:1", late)).toBe("available");
  });

  test("an expired invitation can no longer be answered but is still swept", () => {
    const { room, lobby } = setup();
    const invite = lobby.invite(room, "test", "u:1", "u:2", BREAK);
    const late = BREAK + INVITE_TTL_MS;

    expect(() => lobby.respond(invite.id, "u:2", true, late)).toThrow();
    expect(lobby.sweep(late)).toEqual([invite]);
  });

  test("pendingFor finds the live invitation for the invited player only", () => {
    const { room, lobby } = setup();
    const invite = lobby.invite(room, "test", "u:1", "u:2", BREAK);

    expect(lobby.pendingFor("u:2", BREAK)).toBe(invite);
    expect(lobby.pendingFor("u:1", BREAK)).toBeUndefined();
    expect(lobby.pendingFor("u:2", BREAK + INVITE_TTL_MS)).toBeUndefined();
  });

  test("sweep returns the expired invitations once", () => {
    const { room, lobby } = setup();
    const invite = lobby.invite(room, "test", "u:1", "u:2", BREAK);

    expect(lobby.sweep(BREAK + 1000)).toEqual([]);
    expect(lobby.sweep(BREAK + INVITE_TTL_MS)).toEqual([invite]);
    expect(lobby.sweep(BREAK + INVITE_TTL_MS)).toEqual([]);
  });

  test("an invitation never outlives the break", () => {
    const { room, lobby } = setup();

    const invite = lobby.invite(room, "test", "u:1", "u:2", 150_000);

    expect(invite.expiresAt).toBe(160_000);
  });
});

describe("matches", () => {
  const started = () => {
    const { room, lobby } = setup();
    const invite = lobby.invite(room, "test", "u:1", "u:2", BREAK);
    const { match } = lobby.respond(invite.id, "u:2", true, BREAK);
    if (!match) throw new Error("expected a match");
    return { room, lobby, match };
  };

  test("accepting starts a match and blocks both players", () => {
    const { room, lobby, match } = started();

    expect(match.players).toEqual(["u:1", "u:2"]);
    expect(lobby.statusOf("u:1", BREAK)).toBe("playing");
    expect(lobby.statusOf("u:2", BREAK)).toBe("playing");
    expect(lobby.opponentOf(match, "u:1")).toBe("u:2");
    expect(lobby.seatOf(match, "u:1")).toBe(0);
    expect(lobby.seatOf(match, "u:2")).toBe(1);
    expect(() => lobby.invite(room, "test", "u:3", "u:2", BREAK)).toThrow(
      expect.objectContaining({ status: 409 }),
    );
  });

  test("moves go to the game with the right seat", () => {
    const { lobby } = started();

    const second = lobby.move("u:2", "x", BREAK);
    expect(second.seat).toBe(1);
    expect(second.result).toEqual({ winner: 1 });
    expect(lobby.viewOf(second.match, 0)).toEqual({ moves: 1 });

    expect(() => lobby.move("u:3", "x", BREAK)).toThrow(
      expect.objectContaining({ status: 404 }),
    );
  });

  test("keeps the score of the match for each seat", () => {
    const { lobby, match } = started();

    lobby.move("u:2", "x", BREAK); // this test game: the mover wins
    lobby.move("u:1", "x", BREAK);
    lobby.move("u:2", "x", BREAK);

    expect(lobby.scoreOf(match, 0)).toEqual({ wins: 1, losses: 2, draws: 0 });
    expect(lobby.scoreOf(match, 1)).toEqual({ wins: 2, losses: 1, draws: 0 });
  });

  test("leaving ends the match for both", () => {
    const { lobby, match } = started();

    expect(lobby.leaveMatch("u:2")).toBe(match);

    expect(lobby.statusOf("u:1", BREAK)).toBe("available");
    expect(lobby.statusOf("u:2", BREAK)).toBe("available");
    expect(lobby.leaveMatch("u:2")).toBeUndefined();
  });

  test("the match ends with the break", () => {
    const { lobby } = started();

    expect(lobby.statusOf("u:1", 159_999)).toBe("playing");
    expect(lobby.statusOf("u:1", 160_000)).toBe("available");
    expect(lobby.statusOf("u:2", 160_000)).toBe("available");
    expect(() => lobby.move("u:1", "x", 160_000)).toThrow(
      expect.objectContaining({ status: 404 }),
    );
  });

  test("dropping a player cancels their invitations and match", () => {
    const { room, lobby, match } = started();
    const id = lobby.publicId("u:1");

    expect(lobby.dropPlayer("u:1")).toEqual({ invites: [], match });
    expect(lobby.statusOf("u:2", BREAK)).toBe("available");
    expect(lobby.keyFor(id)).toBeUndefined();

    const invite = lobby.invite(room, "test", "u:3", "u:4", BREAK);
    expect(lobby.dropPlayer("u:4").invites).toEqual([invite]);
    expect(lobby.statusOf("u:3", BREAK)).toBe("available");
  });
});

describe("public ids", () => {
  test("are stable, distinct and resolvable", () => {
    const { lobby } = setup();
    const a = lobby.publicId("u:1");

    expect(lobby.publicId("u:1")).toBe(a);
    expect(lobby.publicId("u:2")).not.toBe(a);
    expect(a).not.toContain("u:1");
    expect(lobby.keyFor(a)).toBe("u:1");
    expect(lobby.keyFor("unknown")).toBeUndefined();
  });
});
