import { io, type Socket } from "socket.io-client";
import { useAuthStore } from "./authStore";
import { eject } from "./api";
import type { ClientEvents, ServerEvents } from "./roomTypes";
export const socket: Socket<ServerEvents, ClientEvents> = io({
  autoConnect: false,
});
socket.on("ejected", () => {
  socket.disconnect();
  eject();
});
socket.on("connect_error", (error) => {
  if (/Session expired or invalid/i.test(error.message)) {
    socket.disconnect();
    eject();
  }
});
function syncToken() {
  socket.disconnect();
  const token = useAuthStore.getState().token;
  if (token) {
    socket.auth = { token };
    socket.connect();
  }
}
useAuthStore.subscribe((state, previous) => {
  if (state.token !== previous.token) syncToken();
});
syncToken();
export function connectSocket(): Promise<void> {
  if (!useAuthStore.getState().token)
    return Promise.reject(new Error("Sign in first"));
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      socket.off("connect", connected);
      socket.off("connect_error", failed);
    };
    const connected = () => {
      cleanup();
      resolve();
    };
    const failed = (error: Error) => {
      cleanup();
      reject(error);
    };
    const timer = setTimeout(() => {
      failed(new Error("Could not connect to the room server"));
    }, 10000);
    socket.once("connect", connected);
    socket.once("connect_error", failed);
    socket.connect();
  });
}
