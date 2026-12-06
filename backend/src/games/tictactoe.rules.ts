import { ApiError } from "../api/common.js";
import { defineGame, type Seat } from "./rules.js";

type Mark = "X" | "O";
type Board = (Mark | null)[];

interface State {
  board: Board;
  turn: Seat; // whose move it is
  last: { winner: Seat | null } | null;
}

// Matches TicTacToeView in frontend/src/lib/tictactoe.ts.
export interface TicTacToeView {
  board: Board;
  you: Mark;
  turn: Mark;
  last: { outcome: "win" | "lose" | "draw" } | null;
}

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

// From the 22-tictactoe branch (backend/src/tictactoe/game.ts).
export function calculateWinner(board: Board): Mark | null {
  for (const [a, b, c] of LINES) {
    const value = board[a];
    if (value && value === board[b] && value === board[c]) return value;
  }
  return null;
}

const markOf = (seat: Seat): Mark => (seat === 0 ? "X" : "O");
const emptyBoard = (): Board => Array<Mark | null>(9).fill(null);

// X (the inviter) opens. A finished game starts the next one at once, X first.
export const ticTacToeRules = defineGame<State>({
  start: () => ({ board: emptyBoard(), turn: 0, last: null }),
  move(state, seat, move) {
    if (
      typeof move !== "number" ||
      !Number.isInteger(move) ||
      move < 0 ||
      move > 8
    )
      throw new ApiError(400, "Invalid cell");
    if (state.turn !== seat) throw new ApiError(409, "It is not your turn");
    if (state.board[move] !== null)
      throw new ApiError(409, "That cell is taken");
    const board = state.board.map((cell, i) =>
      i === move ? markOf(seat) : cell,
    );
    const winner = calculateWinner(board) !== null ? seat : null;
    if (winner === null && board.some((cell) => cell === null))
      return {
        state: { ...state, board, turn: seat === 0 ? 1 : 0 },
      };
    return {
      state: { board: emptyBoard(), turn: 0, last: { winner } },
      result: { winner },
    };
  },
  view(state, seat): TicTacToeView {
    const { last } = state;
    return {
      board: state.board,
      you: markOf(seat),
      turn: markOf(state.turn),
      last: last && {
        outcome:
          last.winner === null ? "draw" : last.winner === seat ? "win" : "lose",
      },
    };
  },
});
