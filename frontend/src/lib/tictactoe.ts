import type { Outcome } from "./rps";

export type Mark = "X" | "O";

// What the server shows one player of a Tic Tac Toe match: the contract the
// backend rules (backend/src/games, registered as "tictactoe") must follow,
// like RpsView does for rock paper scissors.
//  - a move is the index of the cell, 0 to 8;
//  - a finished game is reported through `outcome` and `last`, and a new game
//    starts at once, so there is no rematch step.
export interface TicTacToeView {
  board: (Mark | null)[]; // 9 cells, row by row: 0 is the top left
  you: Mark;
  turn: Mark; // whose move it is
  last: { outcome: Outcome } | null; // result of the previous game
}
