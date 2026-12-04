import { useState } from "react";
import Board from "./Board.tsx";
import { calculateWinner, emptyBoard } from "../tictactoe/game.ts";
import { useMultiplayer } from "../hooks/useMultiplayer.ts";

const buttonClass =
  "cursor-pointer rounded border border-[#e5e4e7] bg-white px-4 py-2 text-[#08060d] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2e303a] dark:bg-[#1f2028] dark:text-gray-100";

interface TicTacToeProps {
  roomId: string;
}

function TicTacToe({ roomId }: TicTacToeProps) {
  const [copied, setCopied] = useState(false);
  const { status, game, error, send } = useMultiplayer(roomId);

  const squares = game?.squares ?? emptyBoard();
  const result = calculateWinner(squares);
  const winner = result?.winner ?? null;
  const isDraw = !winner && squares.every(Boolean);
  const you = game?.you ?? null;
  const isPlayer = you === "X" || you === "O";
  const turn = game?.xIsNext === false ? "O" : "X";
  const bothConnected = !!game && game.players.X && game.players.O;
  const myTurn =
    isPlayer && you === turn && bothConnected && !winner && !isDraw;

  function handlePlay(index: number) {
    if (!myTurn || squares[index]) return;
    send({ type: "play", index });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 1500);
    } catch {
      // el portapapeles puede no estar disponible (p. ej. http fuera de localhost)
    }
  }

  let statusText: string;
  if (status !== "open" || !game) {
    statusText =
      status === "closed" ? "Desconectado, reconectando…" : "Conectando…";
  } else if (winner) {
    statusText = !isPlayer
      ? `¡Ha ganado ${winner}!`
      : winner === you
        ? "¡Has ganado!"
        : "Has perdido";
  } else if (isDraw) {
    statusText = "¡Empate!";
  } else if (!bothConnected) {
    statusText = "Esperando rival… comparte el enlace";
  } else if (!isPlayer) {
    statusText = `Turno de: ${turn}`;
  } else {
    statusText = myTurn ? "Tu turno" : "Turno del rival";
  }

  return (
    <div>
      <h1 className="my-5 text-4xl font-medium tracking-[-1.68px] text-[#08060d] lg:my-8 lg:text-[56px] dark:text-gray-100">
        Tic Tac Toe
      </h1>
      <p className="mb-1">
        Sala <span className="font-mono font-bold">{roomId}</span>
        {you && (
          <>
            {" · "}
            {isPlayer ? (
              <>
                Juegas con{" "}
                <span
                  className={`font-bold ${you === "X" ? "text-[#e53935]" : "text-[#1e88e5]"}`}
                >
                  {you}
                </span>
              </>
            ) : (
              "Sala llena: estás mirando"
            )}
          </>
        )}
      </p>
      <h2 className="mb-2 text-xl font-medium leading-[118%] tracking-[-0.24px] text-[#08060d] lg:text-2xl dark:text-gray-100">
        {statusText}
      </h2>
      {error && <p className="text-sm text-[#e53935]">{error}</p>}
      <Board
        squares={squares}
        onPlay={handlePlay}
        winningLine={result?.line ?? null}
      />
      <div className="flex justify-center gap-2">
        <button
          className={buttonClass}
          onClick={() => {
            void copyLink();
          }}
        >
          {copied ? "¡Copiado!" : "Copiar enlace"}
        </button>
        <button
          className={buttonClass}
          onClick={() => {
            send({ type: "reset" });
          }}
          disabled={!isPlayer || status !== "open"}
        >
          Reiniciar partida
        </button>
      </div>
    </div>
  );
}

export default TicTacToe;
