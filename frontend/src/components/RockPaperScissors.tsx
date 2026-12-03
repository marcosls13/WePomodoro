import { useRps } from "../hooks/useRps";
import { CHOICES, CHOICE_LABEL, OUTCOME_LABEL } from "../lib/rps";

// Pairs with the next player in the room who picks; the server only allows it
// during breaks and records the winner's and loser's totals.
export default function RockPaperScissors() {
  const { waiting, result, score, error, pick } = useRps();

  return (
    <div className="flex w-full flex-col items-center gap-5 text-center dark:text-white">
      <p className="text-sm text-gray-500 dark:text-gray-300">
        Wins {score.wins} · Losses {score.losses} · Draws {score.draws}
      </p>

      <div className="flex flex-wrap justify-center gap-3">
        {CHOICES.map((choice) => (
          <button
            key={choice}
            type="button"
            disabled={waiting}
            onClick={() => void pick(choice)}
            className="cursor-pointer rounded-2xl border border-gray-200 bg-gray-50 px-5 py-4 text-sm font-semibold text-gray-700 transition-all hover:border-red-200 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-900 dark:bg-slate-700 dark:text-white"
          >
            {CHOICE_LABEL[choice]}
          </button>
        ))}
      </div>

      {waiting && (
        <p className="text-sm text-gray-500 dark:text-gray-300">
          Waiting for an opponent to pick...
        </p>
      )}
      {result && (
        <div aria-live="polite">
          <p className="text-lg font-bold">{OUTCOME_LABEL[result.outcome]}</p>
          <p className="text-sm text-gray-500 dark:text-gray-300">
            {CHOICE_LABEL[result.yours]} vs {CHOICE_LABEL[result.theirs]} (
            {result.opponentName})
          </p>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
