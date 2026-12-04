// Lógica y tipos del tres en raya, compartidos por el servidor WebSocket.
// El frontend tiene una copia en frontend/src/tictactoe/game.ts: si cambias
// los tipos o los mensajes aquí, cámbialos también allí.

export type Player = "X" | "O";
export type Role = Player | "spectator";
export type Squares = (Player | null)[];

export interface GameState {
  squares: Squares;
  xIsNext: boolean;
  /** Qué jugadores están conectados ahora mismo */
  players: Record<Player, boolean>;
}

// Mensajes cliente -> servidor
export type ClientMessage = { type: "play"; index: number } | { type: "reset" };

// Mensajes servidor -> cliente
export type ServerMessage =
  | ({ type: "state"; you: Role } & GameState)
  | { type: "error"; message: string };

const LINES: [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function calculateWinner(
  squares: Squares,
): { winner: Player; line: number[] } | null {
  for (const line of LINES) {
    const [a, b, c] = line;
    const value = squares[a];
    if (value && value === squares[b] && value === squares[c]) {
      return { winner: value, line };
    }
  }
  return null;
}

export function emptyBoard(): Squares {
  return Array<Player | null>(9).fill(null);
}
