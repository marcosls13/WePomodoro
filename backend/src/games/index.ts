import type { GameRules } from "./rules.js";
import { rpsRules } from "./rps.rules.js";
import { ticTacToeRules } from "./tictactoe.rules.js";

// Add a game here (and its title/component in the frontend) to make it
// available in the lobby.
export const games: Record<string, GameRules> = {
  rps: rpsRules,
  tictactoe: ticTacToeRules,
};
