import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ClientMessage,
  type GameState,
  type Role,
  type ServerMessage,
} from "../tictactoe/game.ts";

export type ConnectionStatus = "connecting" | "open" | "closed";

export interface MultiplayerState extends GameState {
  you: Role;
}

export const ROOM_PATTERN = /^[a-z0-9-]{1,32}$/i;

export function randomRoomId(): string {
  return Math.random().toString(36).slice(2, 8);
}

// Conecta con el servidor de tres en raya y mantiene el estado de la sala.
export function useMultiplayer(room: string) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [game, setGame] = useState<MultiplayerState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    function connect() {
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(
        `${protocol}://${window.location.host}/ws/tictactoe?room=${encodeURIComponent(room)}`,
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setStatus("open");
      };
      ws.onmessage = (event: MessageEvent<string>) => {
        const msg = JSON.parse(event.data) as ServerMessage;
        if (msg.type === "state") {
          setGame({
            you: msg.you,
            squares: msg.squares,
            xIsNext: msg.xIsNext,
            players: msg.players,
          });
          setError(null);
        } else {
          setError(msg.message);
        }
      };
      ws.onclose = () => {
        if (disposed) return;
        setStatus("closed");
        retry = setTimeout(connect, 1500); // reconexión automática
      };
    }

    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      wsRef.current?.close();
    };
  }, [room]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  return { status, game, error, send };
}
