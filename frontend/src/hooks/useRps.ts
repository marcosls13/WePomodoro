import { useEffect, useState } from "react";
import { socket } from "../socket";
import { request } from "../roomClient";
import { errMsg } from "../api";
import {
  addOutcome,
  EMPTY_SCORE,
  type Choice,
  type RpsResult,
} from "../lib/rps";
export function useRps() {
  const [waiting, setWaiting] = useState(false);
  const [result, setResult] = useState<RpsResult | null>(null);
  const [score, setScore] = useState(EMPTY_SCORE);
  const [error, setError] = useState("");
  useEffect(() => {
    const received = (value: RpsResult) => {
      setWaiting(false);
      setResult(value);
      setScore((old) => addOutcome(old, value.outcome));
    };
    const pending = () => {
      setWaiting(true);
    };
    const disconnected = () => {
      setWaiting(false);
      setError("Connection lost; pick again after reconnecting");
    };
    socket.on("rps:waiting", pending);
    socket.on("rps:result", received);
    socket.on("disconnect", disconnected);
    return () => {
      socket.off("rps:waiting", pending);
      socket.off("rps:result", received);
      socket.off("disconnect", disconnected);
    };
  }, []);
  const pick = async (choice: Choice) => {
    setError("");
    setResult(null);
    try {
      await request((ack) => socket.emit("rps:pick", choice, ack));
    } catch (err) {
      setWaiting(false);
      setError(errMsg(err));
    }
  };
  return { waiting, result, score, error, pick };
}
