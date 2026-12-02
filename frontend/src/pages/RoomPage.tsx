import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate, useParams } from "react-router";
import Room from "./Room";
import {
  getRoomError,
  subscribeRoom,
  joinRoom,
  leaveRoom,
  retainRoomRoute,
  releaseRoomRoute,
} from "../roomClient";
import { socket } from "../socket";
import { errMsg } from "../api";
export default function RoomPage() {
  const { code: routeCode = "" } = useParams();
  const code = routeCode.trim().toUpperCase();
  const navigate = useNavigate();
  const [joinedCode, setJoinedCode] = useState("");
  const connectionError = useSyncExternalStore(subscribeRoom, getRoomError);
  const [error, setError] = useState("");
  useEffect(() => {
    retainRoomRoute();
    const closed = (message: { code: string; reason: string }) => {
      if (message.code === code) void navigate("/create", { replace: true });
    };
    socket.on("room:closed", closed);
    const status = { cancelled: false };
    const isCancelled = () => status.cancelled;
    const fail = (err: unknown) => {
      if (!isCancelled()) setError(errMsg(err));
    };
    void joinRoom(code)
      .then(() => {
        if (isCancelled()) return;
        setJoinedCode(code);
      })
      .catch(fail);
    return () => {
      socket.off("room:closed", closed);
      releaseRoomRoute();
      status.cancelled = true;
    };
  }, [code, navigate]);
  const leave = async () => {
    try {
      await leaveRoom();
      void navigate("/create");
    } catch (err) {
      setError(errMsg(err));
    }
  };
  if (error || connectionError)
    return (
      <div className="flex-grow flex flex-col items-center justify-center gap-4 p-6">
        <p className="dark:text-white">{error || connectionError}</p>
        <button
          onClick={() => void navigate("/create")}
          className="text-red-600"
        >
          Back to rooms
        </button>
      </div>
    );
  if (joinedCode !== code)
    return (
      <div className="animate-pulse text-gray-500 p-8">Joining room...</div>
    );
  return (
    <>
      <Room />
      <div className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-full bg-white px-4 py-2 shadow-md dark:bg-slate-900">
        <span className="font-mono text-sm text-gray-900 dark:text-white">
          {code}
        </span>
        <button
          onClick={() => void leave()}
          className="text-sm font-semibold text-red-600"
        >
          Leave
        </button>
      </div>
    </>
  );
}
