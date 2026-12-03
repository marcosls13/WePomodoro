import { useCallback, useEffect, useReducer, useState } from "react";
import { socket } from "../socket";
import { getRoomSnapshot, request, subscribeRoom } from "../roomClient";
import { errMsg } from "../api";
import { INITIAL_LOBBY, lobbyReducer } from "../lib/lobby";
import type {
  Ack,
  GameEnd,
  GamePlayer,
  GameStarted,
  GameState,
  IncomingInvite,
  InviteEnd,
} from "../roomTypes";

// The invitation/match layer shared by every multiplayer minigame. Mount it
// once (Games.tsx) so popups show wherever the player is in the break view.
export function useGameLobby() {
  const [lobby, dispatch] = useReducer(lobbyReducer, INITIAL_LOBBY);
  const [error, setError] = useState("");

  useEffect(() => {
    const players = (value: GamePlayer[]) => {
      dispatch({ type: "players", players: value });
    };
    const invited = (invite: IncomingInvite) => {
      dispatch({ type: "invited", invite });
    };
    const cancelled = (inviteId: string) => {
      dispatch({ type: "invite-cancelled", inviteId });
    };
    const inviteEnded = (end: InviteEnd) => {
      dispatch({ type: "invite-ended", end });
    };
    const started = (value: GameStarted) => {
      dispatch({ type: "started", started: value });
    };
    const state = (value: GameState) => {
      dispatch({ type: "state", state: value });
    };
    const ended = (end: GameEnd) => {
      dispatch({ type: "ended", end });
    };
    const disconnected = () => {
      dispatch({ type: "reset" });
    };
    socket.on("game:players", players);
    socket.on("game:invited", invited);
    socket.on("game:invite-cancelled", cancelled);
    socket.on("game:invite-ended", inviteEnded);
    socket.on("game:started", started);
    socket.on("game:state", state);
    socket.on("game:ended", ended);
    socket.on("disconnect", disconnected);

    // The server answers only room members, so ask for the current players,
    // match or pending invitation once the room is joined (also after a reconnect).
    const sync = () => {
      void request((ack) => socket.emit("game:sync", ack)).catch(() => null);
    };
    let inRoom = getRoomSnapshot() !== null;
    if (inRoom) sync();
    const unsubscribe = subscribeRoom(() => {
      const joined = getRoomSnapshot() !== null;
      if (joined && !inRoom) sync();
      inRoom = joined;
    });

    return () => {
      socket.off("game:players", players);
      socket.off("game:invited", invited);
      socket.off("game:invite-cancelled", cancelled);
      socket.off("game:invite-ended", inviteEnded);
      socket.off("game:started", started);
      socket.off("game:state", state);
      socket.off("game:ended", ended);
      socket.off("disconnect", disconnected);
      unsubscribe();
    };
  }, []);

  // Runs one request; the server's reply events update the lobby, so only the
  // failure needs handling here.
  const act = useCallback(async (send: (ack: Ack) => void) => {
    setError("");
    try {
      await request(send);
      return true;
    } catch (err) {
      setError(errMsg(err));
      return false;
    }
  }, []);

  const invite = (game: string, playerId: string) =>
    act((ack) => socket.emit("game:invite", game, playerId, ack));
  const respond = async (inviteId: string, accept: boolean) => {
    const ok = await act((ack) =>
      socket.emit("game:respond", inviteId, accept, ack),
    );
    // A stale invitation (expired, inviter gone) cannot be answered: close it.
    if (!ok) dispatch({ type: "invite-cancelled", inviteId });
  };
  const move = (value: unknown) =>
    act((ack) => socket.emit("game:move", value, ack));
  const leave = () => act((ack) => socket.emit("game:leave", ack));
  const dismiss = (popup: "declined" | "opponentLeft") => {
    dispatch({ type: "dismiss", popup });
  };

  return { ...lobby, error, invite, respond, move, leave, dismiss };
}

export type GameLobbyApi = ReturnType<typeof useGameLobby>;
