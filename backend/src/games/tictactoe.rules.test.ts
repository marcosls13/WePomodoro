import { describe, expect, test } from "vitest";
import { ticTacToeRules, type TicTacToeView } from "./tictactoe.rules.js";

const run = (moves: number[]) => {
  let state = ticTacToeRules.start();
  let result;
  moves.forEach((cell, i) => {
    const out = ticTacToeRules.move(state, (i % 2) as 0 | 1, cell);
    state = out.state;
    result = out.result;
  });
  return { state, result };
};
const view = (state: unknown, seat: 0 | 1) =>
  ticTacToeRules.view(state, seat) as TicTacToeView;

describe("tictactoe rules", () => {
  test("X opens and turns alternate", () => {
    const { state } = run([4]);
    expect(view(state, 1)).toMatchObject({ you: "O", turn: "O" });
    expect(view(state, 0).board[4]).toBe("X");
  });

  test("rejects wrong turn, taken cell and bad cell", () => {
    const { state } = run([4]);
    expect(() => ticTacToeRules.move(state, 0, 0)).toThrow("not your turn");
    expect(() => ticTacToeRules.move(state, 1, 4)).toThrow("taken");
    expect(() => ticTacToeRules.move(state, 1, 9)).toThrow("Invalid");
    expect(() => ticTacToeRules.move(state, 1, "1")).toThrow("Invalid");
  });

  test("three in a row wins and a new game starts", () => {
    const { state, result } = run([0, 3, 1, 4, 2]);
    expect(result).toEqual({ winner: 0 });
    expect(view(state, 0).last).toEqual({ outcome: "win" });
    expect(view(state, 1).last).toEqual({ outcome: "lose" });
    expect(view(state, 0).board.every((c) => c === null)).toBe(true);
  });

  test("a full board is a draw", () => {
    const { state, result } = run([0, 1, 2, 4, 3, 5, 7, 6, 8]);
    expect(result).toEqual({ winner: null });
    expect(view(state, 0).last).toEqual({ outcome: "draw" });
  });
});
