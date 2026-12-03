import { motion } from "motion/react";
import type { GameLobbyApi } from "../hooks/useGameLobby";
import { gameTitle } from "../lib/games";
import CookieClicker from "./CookieClicker";
import RockPaperScissors from "./RockPaperScissors";
import TicTacToe from "./TicTacToe";

export default function GameView({
  gameType,
  lobby,
}: {
  gameType: string;
  lobby: GameLobbyApi;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col items-center justify-center w-full h-full bg-gray-50/50 rounded-2xl border border-gray-200 p-8 text-center"
    >
      <h4 className="text-lg font-bold text-gray-800 dark:text-white capitalize mb-2">
        {gameTitle(gameType)}
      </h4>
      {gameType === "rps" && <RockPaperScissors lobby={lobby} />}
      {gameType === "tictactoe" && <TicTacToe lobby={lobby} />}
      {gameType === "cookie" && <CookieClicker />}
    </motion.div>
  );
}
