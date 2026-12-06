import { socket, connectSocket } from "./socket";
import type { Ack, RoomHandle, RoomSettings, RoomState } from "./roomTypes";
export type { RoomHandle, RoomSettings } from "./roomTypes";
type Snapshot = RoomState & { receivedAt: number };
let current: Snapshot | null = null;
let roomError = "";
export const getRoomError = () => roomError;
let desiredCode: string | null = null;
const listeners = new Set<() => void>();
export const subscribeRoom = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const getRoomSnapshot = () => current;
function publish(state: RoomState | null) {
  if (state) roomError = "";
  current = state ? { ...state, receivedAt: Date.now() } : null;
  for (const listener of listeners) listener();
}
export async function request(
  send: (ack: Ack) => void,
): Promise<RoomState | null> {
  await connectSocket();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error("Room server did not respond; reconnect before retrying"),
      );
    }, 10000);
    send((reply) => {
      clearTimeout(timer);
      if (reply.ok) resolve(reply.value);
      else reject(new Error(reply.error));
    });
  });
}
function accept(state: RoomState | null): RoomState {
  if (!state) throw new Error("Missing room state");
  desiredCode = state.code;
  publish(state);
  return state;
}
export async function createRoom(settings: RoomSettings): Promise<RoomHandle> {
  return accept(
    await request((ack) => socket.emit("room:create", settings, ack)),
  );
}
export async function joinRoom(code: string): Promise<RoomHandle> {
  return accept(
    await request((ack) =>
      socket.emit("room:join", code.trim().toUpperCase(), ack),
    ),
  );
}
export async function leaveRoom(): Promise<void> {
  desiredCode = null;
  await request((ack) => socket.emit("room:leave", ack));
  publish(null);
}
export async function startRoom(): Promise<void> {
  accept(await request((ack) => socket.emit("room:start", ack)));
}
socket.on("room:closed", ({ code }) => {
  if (code !== desiredCode) return;
  desiredCode = null;
  roomError = "";
  publish(null);
});
socket.on("chat:message", (message) => {
  if (!current) return;
  // Preserve receivedAt/serverNow: chat must not change the timer's clock offset.
  current = {
    ...current,
    messages: [
      ...current.messages.filter((item) => item.id !== message.id),
      message,
    ].slice(-100),
  };
  for (const listener of listeners) listener();
});
socket.on("timer:state", (state) => {
  if (state.code === desiredCode) publish(state);
});
socket.on("connect", () => {
  if (desiredCode)
    void joinRoom(desiredCode).catch((error: unknown) => {
      roomError =
        error instanceof Error ? error.message : "Could not rejoin room";
      publish(null);
    });
});
socket.on("disconnect", () => {
  publish(null);
});

// Delay cleanup by one task so React StrictMode's trial unmount can cancel it.
let routeLeaveTimer: ReturnType<typeof setTimeout> | null = null;
export function retainRoomRoute() {
  if (routeLeaveTimer !== null) clearTimeout(routeLeaveTimer);
  routeLeaveTimer = null;
}
export function releaseRoomRoute() {
  routeLeaveTimer = setTimeout(() => {
    routeLeaveTimer = null;
    if (desiredCode)
      void leaveRoom().catch(() => {
        socket.disconnect();
      });
  }, 0);
}
