// What a minigame must provide. The lobby (lobby.ts) pairs two players and
// routes their moves here; it knows nothing about any particular game.
export type Seat = 0 | 1; // 0 is the player who sent the invitation

// Returned when a move finishes a game (or a round). winner null is a draw.
export interface GameResult {
  winner: Seat | null;
}

export interface GameRules {
  start(): unknown;
  // Throws an ApiError for an illegal move (wrong turn, invalid choice...).
  move(
    state: unknown,
    seat: Seat,
    move: unknown,
  ): { state: unknown; result?: GameResult };
  // What one player may see: hide whatever belongs to the other seat.
  view(state: unknown, seat: Seat): unknown;
}

// Lets each game type its own state and view; the lobby stores them as unknown.
export function defineGame<S>(rules: {
  start(): S;
  move(state: S, seat: Seat, move: unknown): { state: S; result?: GameResult };
  view(state: S, seat: Seat): unknown;
}): GameRules {
  return {
    start: () => rules.start(),
    move: (state, seat, move) => rules.move(state as S, seat, move),
    view: (state, seat) => rules.view(state as S, seat),
  };
}
