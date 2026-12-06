import { describe, expect, test } from "vitest";
import { INITIAL_LOBBY, lobbyReducer, type LobbyState } from "./lobby";

const started: LobbyState = lobbyReducer(INITIAL_LOBBY, {
  type: "started",
  started: {
    game: "rps",
    opponent: "Bob",
    view: { round: 1 },
    score: { wins: 2, losses: 1, draws: 0 },
  },
});

describe("lobbyReducer", () => {
  test("keeps the player list the server sends", () => {
    const players = [
      { id: "a", name: "Ana", status: "available" as const, you: true },
    ];

    expect(
      lobbyReducer(INITIAL_LOBBY, { type: "players", players }).players,
    ).toBe(players);
  });

  test("an invitation shows and is cancelled only by its own id", () => {
    const invite = { inviteId: "i1", game: "rps", from: "Ana" };
    const shown = lobbyReducer(INITIAL_LOBBY, { type: "invited", invite });

    expect(shown.incoming).toEqual(invite);
    expect(
      lobbyReducer(shown, { type: "invite-cancelled", inviteId: "other" }),
    ).toBe(shown);
    expect(
      lobbyReducer(shown, { type: "invite-cancelled", inviteId: "i1" })
        .incoming,
    ).toBeNull();
  });

  test("a declined invitation shows a popup until dismissed", () => {
    const end = { reason: "declined" as const, name: "Bob" };
    const shown = lobbyReducer(INITIAL_LOBBY, { type: "invite-ended", end });

    expect(shown.declined).toEqual(end);
    expect(
      lobbyReducer(shown, { type: "dismiss", popup: "declined" }).declined,
    ).toBeNull();
  });

  test("starting a match clears invitations and popups", () => {
    const busy = lobbyReducer(
      lobbyReducer(INITIAL_LOBBY, {
        type: "invited",
        invite: { inviteId: "i1", game: "rps", from: "Ana" },
      }),
      { type: "invite-ended", end: { reason: "expired", name: "Bob" } },
    );

    const next = lobbyReducer(busy, {
      type: "started",
      started: {
        game: "rps",
        opponent: "Bob",
        view: null,
        score: { wins: 0, losses: 0, draws: 0 },
      },
    });

    expect(next.incoming).toBeNull();
    expect(next.declined).toBeNull();
    expect(next.match).toMatchObject({
      game: "rps",
      opponent: "Bob",
      score: { wins: 0, losses: 0, draws: 0 },
    });
  });

  test("game state updates the view and takes the server score", () => {
    const score = { wins: 3, losses: 1, draws: 2 };
    const next = lobbyReducer(started, {
      type: "state",
      state: {
        game: "rps",
        view: { round: 2, picked: true },
        score,
        outcome: "win",
      },
    });

    expect(next.match?.view).toEqual({ round: 2, picked: true });
    expect(next.match?.score).toEqual(score);
  });

  test("a match restored after a reload keeps the score", () => {
    expect(started.match?.score).toEqual({ wins: 2, losses: 1, draws: 0 });
  });

  test("ignores state for a game that is not the current match", () => {
    expect(
      lobbyReducer(started, {
        type: "state",
        state: {
          game: "tictactoe",
          view: {},
          score: started.match?.score ?? { wins: 0, losses: 0, draws: 0 },
          outcome: "win",
        },
      }),
    ).toBe(started);
    expect(
      lobbyReducer(INITIAL_LOBBY, {
        type: "state",
        state: {
          game: "rps",
          view: {},
          score: { wins: 0, losses: 0, draws: 0 },
          outcome: null,
        },
      }),
    ).toBe(INITIAL_LOBBY);
  });

  test("the match ends; only an opponent leaving shows a popup", () => {
    const left = lobbyReducer(started, {
      type: "ended",
      end: { reason: "opponent-left", name: "Bob" },
    });
    expect(left.match).toBeNull();
    expect(left.opponentLeft).toBe("Bob");
    expect(
      lobbyReducer(left, { type: "dismiss", popup: "opponentLeft" })
        .opponentLeft,
    ).toBeNull();

    const mine = lobbyReducer(started, {
      type: "ended",
      end: { reason: "you-left", name: "Bob" },
    });
    expect(mine.match).toBeNull();
    expect(mine.opponentLeft).toBeNull();
  });

  test("reset returns to the empty lobby", () => {
    expect(lobbyReducer(started, { type: "reset" })).toBe(INITIAL_LOBBY);
  });
});
