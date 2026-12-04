import type { IncomingMessage, Server } from "http";
import type { Duplex } from "stream";
import { WebSocketServer, WebSocket, type RawData } from "ws";

import {
  calculateWinner,
  emptyBoard,
  type ClientMessage,
  type Player,
  type Role,
  type ServerMessage,
  type Squares,
} from "./game.js";

export const WS_PATH = "/ws/tictactoe";
const ROOM_PATTERN = /^[a-z0-9-]{1,32}$/i;

interface Room {
  squares: Squares;
  xIsNext: boolean;
  clients: Map<WebSocket, Role>;
}

// Todas las partidas viven en memoria: se pierden al reiniciar el servidor.
const rooms = new Map<string, Room>();

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function playerSocket(room: Room, player: Player): WebSocket | null {
  for (const [ws, role] of room.clients) if (role === player) return ws;
  return null;
}

function broadcast(room: Room): void {
  const players = {
    X: playerSocket(room, "X") !== null,
    O: playerSocket(room, "O") !== null,
  };
  for (const [ws, you] of room.clients) {
    send(ws, {
      type: "state",
      you,
      squares: room.squares,
      xIsNext: room.xIsNext,
      players,
    });
  }
}

function rawToString(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf-8");
  return new TextDecoder().decode(data);
}

function parseMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null; // mensaje no válido: se ignora
  }
  if (typeof data !== "object" || data === null) return null;
  const { type, index } = data as Record<string, unknown>;
  if (type === "reset") return { type: "reset" };
  if (
    type === "play" &&
    typeof index === "number" &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < 9
  ) {
    return { type: "play", index };
  }
  return null;
}

function handleConnection(ws: WebSocket, roomId: string): void {
  let room = rooms.get(roomId);
  if (!room) {
    room = { squares: emptyBoard(), xIsNext: true, clients: new Map() };
    rooms.set(roomId, room);
  }
  const currentRoom = room;

  // Ocupa el primer hueco libre; si no hay, entra como espectador
  const role: Role = !playerSocket(currentRoom, "X")
    ? "X"
    : !playerSocket(currentRoom, "O")
      ? "O"
      : "spectator";
  currentRoom.clients.set(ws, role);
  broadcast(currentRoom);

  ws.on("message", (data) => {
    const msg = parseMessage(rawToString(data));
    if (!msg) return;

    // El rol puede cambiar si un espectador ocupa el hueco de un jugador
    const myRole = currentRoom.clients.get(ws);
    if (myRole === undefined || myRole === "spectator") {
      send(ws, {
        type: "error",
        message: "Los espectadores no pueden jugar",
      });
      return;
    }

    if (msg.type === "reset") {
      currentRoom.squares = emptyBoard();
      currentRoom.xIsNext = true;
      broadcast(currentRoom);
      return;
    }

    const turn: Player = currentRoom.xIsNext ? "X" : "O";
    if (myRole !== turn) {
      send(ws, { type: "error", message: "No es tu turno" });
      return;
    }
    if (!playerSocket(currentRoom, "X") || !playerSocket(currentRoom, "O")) {
      send(ws, { type: "error", message: "Esperando al rival" });
      return;
    }
    if (currentRoom.squares[msg.index] || calculateWinner(currentRoom.squares))
      return;

    currentRoom.squares = currentRoom.squares.map((s, i) =>
      i === msg.index ? turn : s,
    );
    currentRoom.xIsNext = !currentRoom.xIsNext;
    broadcast(currentRoom);
  });

  ws.on("close", () => {
    const leftRole = currentRoom.clients.get(ws);
    currentRoom.clients.delete(ws);
    if (currentRoom.clients.size === 0) {
      rooms.delete(roomId);
      return;
    }
    // Si se fue un jugador, un espectador ocupa su sitio
    if (leftRole && leftRole !== "spectator") {
      for (const [other, otherRole] of currentRoom.clients) {
        if (otherRole === "spectator") {
          currentRoom.clients.set(other, leftRole);
          break;
        }
      }
    }
    broadcast(currentRoom);
  });
}

/** Monta el servidor WebSocket del tres en raya sobre el servidor HTTP de Express. */
export function attachTicTacToe(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? "", "http://localhost");
    if (url.pathname !== WS_PATH) return;

    const roomId = url.searchParams.get("room") ?? "";
    if (!ROOM_PATTERN.test(roomId)) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      handleConnection(ws, roomId.toLowerCase());
    });
  });
}
