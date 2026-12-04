import { Navigate, useParams } from "react-router";
import TicTacToe from "../components/Tictactoe.tsx";
import { ROOM_PATTERN, randomRoomId } from "../hooks/useMultiplayer.ts";

export default function TicTacToePage() {
  const { roomId } = useParams();

  // Sin sala (o con un nombre no válido) se crea una nueva al azar
  if (!roomId || !ROOM_PATTERN.test(roomId)) {
    return <Navigate to={`/tictactoe/${randomRoomId()}`} replace />;
  }

  const room = roomId.toLowerCase();
  return <TicTacToe key={room} roomId={room} />;
}
