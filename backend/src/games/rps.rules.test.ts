import { describe, expect, test } from "vitest";
import { rpsRules, type RpsView } from "./rps.rules.js";

const play = (picks: [unknown, unknown]) => {
  let state = rpsRules.start();
  let result;
  for (const [seat, pick] of [[0, picks[0]] as const, [1, picks[1]] as const]) {
    const out = rpsRules.move(state, seat, pick);
    state = out.state;
    result = out.result;
  }
  return { state, result };
};
const view = (state: unknown, seat: 0 | 1) =>
  rpsRules.view(state, seat) as RpsView;

describe("rps rules", () => {
  test("a pick stays hidden from the opponent", () => {
    const { state } = {
      state: rpsRules.move(rpsRules.start(), 0, "rock").state,
    };

    expect(view(state, 0)).toMatchObject({
      picked: true,
      opponentPicked: false,
    });
    expect(view(state, 1)).toMatchObject({
      picked: false,
      opponentPicked: true,
    });
    expect(JSON.stringify(view(state, 1))).not.toContain("rock");
  });

  test("the round resolves when both have picked", () => {
    const { state, result } = play(["rock", "scissors"]);

    expect(result).toEqual({ winner: 0 });
    expect(view(state, 0).last).toEqual({
      yours: "rock",
      theirs: "scissors",
      outcome: "win",
    });
    expect(view(state, 1).last?.outcome).toBe("lose");
  });

  test("a draw has no winner", () => {
    const { state, result } = play(["paper", "paper"]);

    expect(result).toEqual({ winner: null });
    expect(view(state, 0).last?.outcome).toBe("draw");
  });

  test("the next round starts clean", () => {
    const { state } = play(["rock", "paper"]);

    expect(view(state, 0)).toMatchObject({
      round: 2,
      picked: false,
      opponentPicked: false,
    });
  });

  test("rejects invalid or repeated picks", () => {
    const state = rpsRules.move(rpsRules.start(), 0, "rock").state;

    expect(() => rpsRules.move(state, 1, "lizard")).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => rpsRules.move(state, 0, "paper")).toThrow(
      expect.objectContaining({ status: 409 }),
    );
  });
});
