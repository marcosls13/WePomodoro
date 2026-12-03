import type { GameLobbyApi } from "../hooks/useGameLobby";
import { OUTCOME_LABEL } from "../lib/rps";
import type { TicTacToeView } from "../lib/tictactoe";
import GameLobbyList from "./GameLobbyList";

// The lobby picks the opponent; this screen only plays the match. The rules and
// the winner come from the server (see TicTacToeView for the contract).
export default function TicTacToe({ lobby }: { lobby: GameLobbyApi }) {
  const { match } = lobby;
  if (match?.game !== "tictactoe")
    return <GameLobbyList lobby={lobby} game="tictactoe" />;

  const view = match.view as TicTacToeView;
  const { score } = match;
  const myTurn = view.turn === view.you;

  return (
    <div className="flex w-full flex-col items-center gap-4 text-center dark:text-white">
      <p className="text-sm font-semibold">
        vs {match.opponent} · you are {view.you}
      </p>
      <p className="text-sm text-gray-500 dark:text-gray-300">
        Wins {score.wins} · Losses {score.losses} · Draws {score.draws}
      </p>

      <div
        role="grid"
        aria-label="Tic Tac Toe board"
        className="grid grid-cols-3 gap-2"
      >
        {view.board.map((cell, index) => (
          <button
            // The board is a fixed set of nine cells, so the index is the identity.
            // eslint-disable-next-line react-x/no-array-index-key
            key={index}
            type="button"
            disabled={!myTurn || cell !== null}
            aria-label={`Cell ${String(index + 1)}${cell ? `, ${cell}` : ""}`}
            onClick={() => void lobby.move(index)}
            className={`h-20 w-20 cursor-pointer rounded-2xl border border-gray-200 bg-gray-50 text-3xl font-bold transition-colors hover:border-red-200 disabled:cursor-not-allowed dark:border-slate-900 dark:bg-slate-700 ${
              cell === "X" ? "text-red-600" : "text-gray-700 dark:text-white"
            }`}
          >
            {cell}
          </button>
        ))}
      </div>

      <p
        className="text-sm text-gray-500 dark:text-gray-300"
        aria-live="polite"
      >
        {myTurn ? "Your turn" : `Waiting for ${match.opponent}...`}
      </p>
      {view.last && (
        <p className="text-lg font-bold">
          Last game: {OUTCOME_LABEL[view.last.outcome]}
        </p>
      )}
      {lobby.error && <p className="text-sm text-red-600">{lobby.error}</p>}

      <button
        type="button"
        onClick={() => void lobby.leave()}
        className="cursor-pointer text-sm font-bold text-gray-400 hover:text-black dark:hover:text-white"
      >
        Leave match
      </button>
    </div>
  );
}
