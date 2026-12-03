import { useState } from "react";
import { AnimatePresence } from "motion/react";
import GamesMenu from "./GamesMenu";
import GameView from "./GameView";
import GamePopups from "./GamePopups";
import { useGameLobby } from "../hooks/useGameLobby";

export default function Games() {
  const [chosenGame, setChosenGame] = useState<string | null>(null);
  // Mounted here so invitations arrive wherever the player is in the break view.
  const lobby = useGameLobby();
  // Accepting an invitation opens its game; a running match keeps it open.
  const selectedGame = lobby.match?.game ?? chosenGame;

  return (
    <div className="flex md:flex-2/3 flex-col h-full border border-gray-100 rounded-3xl p-6 bg-white shadow-sm relative overflow-hidden dark:bg-slate-800">
      <div className="flex items-center justify-between pb-4 mb-4 border-b border-gray-100">
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">
            Break Room Games
          </h3>
          <p className="text-xs text-gray-500">Rest and play some games!</p>
        </div>

        {selectedGame && (
          <button
            onClick={() => {
              // The only way out of a match is leaving it.
              if (lobby.match) void lobby.leave();
              setChosenGame(null);
            }}
            className="text-xs font-semibold px-3.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-full transition-colors cursor-pointer"
          >
            ← Back to menu
          </button>
        )}
      </div>

      <div className="flex-grow flex items-center justify-center relative overflow-y-auto">
        <AnimatePresence mode="wait">
          {!selectedGame ? (
            <GamesMenu key="menu" onSelectGame={setChosenGame} />
          ) : (
            <GameView
              key={selectedGame}
              gameType={selectedGame}
              lobby={lobby}
            />
          )}
        </AnimatePresence>
      </div>
      <GamePopups lobby={lobby} />
    </div>
  );
}
