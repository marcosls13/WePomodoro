import type { GameLobbyApi } from "../hooks/useGameLobby";
import { CHOICES, CHOICE_LABEL, OUTCOME_LABEL, type RpsView } from "../lib/rps";
import GameLobbyList from "./GameLobbyList";

// The lobby picks the opponent; this screen only plays the match.
export default function RockPaperScissors({ lobby }: { lobby: GameLobbyApi }) {
  const { match } = lobby;
  if (match?.game !== "rps") return <GameLobbyList lobby={lobby} game="rps" />;

  const view = match.view as RpsView;
  const { score } = match;

  return (
    <div className="flex w-full flex-col items-center gap-5 text-center dark:text-white">
      <p className="text-sm font-semibold">vs {match.opponent}</p>
      <p className="text-sm text-gray-500 dark:text-gray-300">
        Wins {score.wins} · Losses {score.losses} · Draws {score.draws}
      </p>

      <div className="flex flex-wrap justify-center gap-3">
        {CHOICES.map((choice) => (
          <button
            key={choice}
            type="button"
            disabled={view.picked}
            onClick={() => void lobby.move(choice)}
            className="cursor-pointer rounded-2xl border border-gray-200 bg-gray-50 px-5 py-4 text-sm font-semibold text-gray-700 transition-all hover:border-red-200 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-900 dark:bg-slate-700 dark:text-white"
          >
            {CHOICE_LABEL[choice]}
          </button>
        ))}
      </div>

      {view.picked && (
        <p className="text-sm text-gray-500 dark:text-gray-300">
          Waiting for {match.opponent} to pick...
        </p>
      )}
      {view.last && (
        <div aria-live="polite">
          <p className="text-lg font-bold">
            {OUTCOME_LABEL[view.last.outcome]}
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-300">
            {CHOICE_LABEL[view.last.yours]} vs {CHOICE_LABEL[view.last.theirs]}
          </p>
        </div>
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
