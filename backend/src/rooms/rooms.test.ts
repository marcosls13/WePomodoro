import { describe, expect, test } from "vitest";
import { ApiError } from "../api/common.js";
import {
  addChatMessage,
  breakEndsAt,
  createRoom,
  deleteEmptyRoom,
  focusedSeconds,
  getRoom,
  roomState,
  startRoom,
} from "./rooms.js";

const settings = { focusSeconds: 100, breakSeconds: 60 };
const make = () => createRoom(settings, "creator");

describe("createRoom", () => {
  test("builds an unstarted room with a six-character code", () => {
    const room = make();

    expect(room.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(room.startedAt).toBeNull();
    expect(room.creatorKey).toBe("creator");
    expect(room.settings).toEqual(settings);
    expect(room.messages).toEqual([]);
  });

  test("rejects durations outside 60..3600 seconds", () => {
    for (const bad of [59, 3601, 1.5, "100", null]) {
      expect(() =>
        createRoom({ focusSeconds: bad, breakSeconds: 60 }, "c"),
      ).toThrow(ApiError);
      expect(() =>
        createRoom({ focusSeconds: 60, breakSeconds: bad }, "c"),
      ).toThrow(ApiError);
    }
    expect(() => createRoom(null, "c")).toThrow(ApiError);
    expect(() =>
      createRoom({ focusSeconds: 60, breakSeconds: 3600 }, "c"),
    ).not.toThrow();
  });
});

describe("getRoom / deleteEmptyRoom", () => {
  test("finds rooms case-insensitively and ignores whitespace", () => {
    const room = make();

    expect(getRoom(room.code)).toBe(room);
    expect(getRoom(` ${room.code.toLowerCase()} `)).toBe(room);
    expect(getRoom("ZZZZZZ")).toBeUndefined();
  });

  test("only deletes a room with no members", () => {
    const room = make();
    room.members.add("socket-1");

    deleteEmptyRoom(room);
    expect(getRoom(room.code)).toBe(room);

    room.members.clear();
    deleteEmptyRoom(room);
    expect(getRoom(room.code)).toBeUndefined();
  });
});

describe("startRoom", () => {
  test("only the creator can start, and a restart keeps the first time", () => {
    const room = make();

    expect(() => {
      startRoom(room, 1000, "someone-else");
    }).toThrow(expect.objectContaining({ status: 403 }));
    expect(room.startedAt).toBeNull();

    startRoom(room, 1000, "creator");
    startRoom(room, 9999, "creator");
    expect(room.startedAt).toBe(1000);
  });
});

describe("roomState", () => {
  test("exposes a copy of the messages with the server clock", () => {
    const room = make();
    addChatMessage(room, { id: "1", senderId: "a", sender: "A", text: "hi" });

    const state = roomState(room, 5000);

    expect(state).toMatchObject({
      code: room.code,
      settings,
      startedAt: null,
      serverNow: 5000,
    });
    expect(state.messages).toEqual(room.messages);
    expect(state.messages).not.toBe(room.messages);
  });
});

describe("addChatMessage", () => {
  test("keeps only the latest 100 messages", () => {
    const room = make();
    for (let i = 0; i < 105; i++)
      addChatMessage(room, {
        id: String(i),
        senderId: "a",
        sender: "A",
        text: `m${i}`,
      });

    expect(room.messages).toHaveLength(100);
    expect(room.messages[0]?.id).toBe("5");
    expect(room.messages.at(-1)?.id).toBe("104");
  });
});

describe("focusedSeconds", () => {
  // cycle = 160s: focus 0-100, break 100-160, focus 160-260, ...
  const started = () => {
    const room = make();
    startRoom(room, 0, "creator");
    return room;
  };

  test("is 0 before the room starts", () => {
    expect(focusedSeconds(make(), 0, 1_000_000)).toBe(0);
  });

  test("counts focus time and skips breaks", () => {
    const room = started();

    expect(focusedSeconds(room, 0, 60_000)).toBe(60);
    expect(focusedSeconds(room, 0, 100_000)).toBe(100);
    expect(focusedSeconds(room, 0, 150_000)).toBe(100); // all break after 100s
    expect(focusedSeconds(room, 100_000, 150_000)).toBe(0);
  });

  test("counts full cycles", () => {
    const room = started();

    expect(focusedSeconds(room, 0, 300_000)).toBe(200);
    expect(focusedSeconds(room, 0, 345_000)).toBe(225);
  });

  test("never goes negative", () => {
    const room = started();

    expect(focusedSeconds(room, 60_000, 10_000)).toBe(0);
  });
});

describe("breakEndsAt", () => {
  // focus 0-100s, break 100-160s, focus 160-260s, break 260-320s
  test("is null before the start and while focusing", () => {
    expect(breakEndsAt(make(), 50_000)).toBeNull();

    const room = make();
    startRoom(room, 0, "creator");
    expect(breakEndsAt(room, 0)).toBeNull();
    expect(breakEndsAt(room, 99_999)).toBeNull();
    expect(breakEndsAt(room, 160_000)).toBeNull();
    expect(breakEndsAt(room, -1)).toBeNull();
  });

  test("returns when the current break ends", () => {
    const room = make();
    startRoom(room, 0, "creator");

    expect(breakEndsAt(room, 100_000)).toBe(160_000);
    expect(breakEndsAt(room, 150_000)).toBe(160_000);
    expect(breakEndsAt(room, 270_000)).toBe(320_000);
  });
});
