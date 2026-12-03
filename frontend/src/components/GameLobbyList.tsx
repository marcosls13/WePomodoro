import type { GameLobbyApi } from "../hooks/useGameLobby";

// Everyone in the room, to invite one of them to `game`. Shown by any
// multiplayer game while the player is not in a match.
export default function GameLobbyList({
  lobby,
  game,
}: {
  lobby: GameLobbyApi;
  game: string;
}) {
  const me = lobby.players.find((player) => player.you);
  const others = lobby.players.filter((player) => !player.you);
  const waiting = me?.status === "inviting";

  return (
    <div className="flex w-full max-w-sm flex-col gap-3 text-left dark:text-white">
      <p className="text-sm text-gray-500 dark:text-gray-300">
        {waiting
          ? "Waiting for an answer to your invitation..."
          : "Choose a player to challenge:"}
      </p>
      {others.length === 0 && (
        <p className="text-sm text-gray-500 dark:text-gray-300">
          No one else is in the room yet.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {others.map((player) => (
          <li
            key={player.id}
            className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3 dark:border-slate-900 dark:bg-slate-700"
          >
            <span className="min-w-0 truncate text-sm font-semibold">
              {player.name}
            </span>
            {player.status === "available" ? (
              <button
                type="button"
                disabled={me?.status !== "available"}
                onClick={() => void lobby.invite(game, player.id)}
                className="cursor-pointer rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Challenge
              </button>
            ) : (
              <span className="text-xs text-gray-500 dark:text-gray-300">
                Busy
              </span>
            )}
          </li>
        ))}
      </ul>
      {lobby.error && <p className="text-sm text-red-600">{lobby.error}</p>}
    </div>
  );
}
