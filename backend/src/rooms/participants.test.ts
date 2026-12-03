import { describe, expect, test } from "vitest";
import { Participants } from "./participants.js";
import { createRoom, startRoom } from "./rooms.js";

// cycle = 160s: focus 0-100s, break 100-160s
function startedRoom() {
  const room = createRoom({ focusSeconds: 100, breakSeconds: 60 }, "creator");
  startRoom(room, 0, "creator");
  return room;
}

describe("Participants", () => {
  test("one room per identity", () => {
    const p = new Participants();
    const a = startedRoom();
    const b = startedRoom();

    p.join("ana", "s1", a, 0);

    expect(p.roomOf("ana")).toBe(a);
    expect(() => {
      p.join("ana", "s2", b, 0);
    }).toThrow(expect.objectContaining({ status: 409 }));
    expect(b.members.size).toBe(0);
  });

  test("overlapping tabs credit the focus time once, on the last leave", () => {
    const p = new Participants();
    const room = startedRoom();

    p.join("ana", "s1", room, 0);
    p.join("ana", "s2", room, 10_000);
    expect(room.members).toEqual(new Set(["s1", "s2"]));

    expect(p.leave("ana", "s1", 40_000)).toEqual({
      room,
      finished: false,
      seconds: 0,
    });
    expect(p.roomOf("ana")).toBe(room);

    expect(p.leave("ana", "s2", 60_000)).toEqual({
      room,
      finished: true,
      seconds: 60, // from the first join, not per tab
    });
    expect(p.roomOf("ana")).toBeUndefined();
    expect(room.members.size).toBe(0);
  });

  test("credits only focus time, not breaks", () => {
    const p = new Participants();
    const room = startedRoom();

    p.join("ana", "s1", room, 0);

    expect(p.leave("ana", "s1", 140_000)?.seconds).toBe(100);
  });

  test("leaving an unknown identity or socket does nothing", () => {
    const p = new Participants();
    const room = startedRoom();
    p.join("ana", "s1", room, 0);

    expect(p.leave("bob", "s1", 1000)).toBeNull();
    expect(p.leave("ana", "other", 1000)).toBeNull();
    expect(p.roomOf("ana")).toBe(room);
  });

  test("can join another room after fully leaving", () => {
    const p = new Participants();
    const a = startedRoom();
    const b = startedRoom();

    p.join("ana", "s1", a, 0);
    p.leave("ana", "s1", 1000);

    expect(() => {
      p.join("ana", "s2", b, 2000);
    }).not.toThrow();
    expect(p.roomOf("ana")).toBe(b);
  });

  test("lists each identity in a room once, whatever its tabs", () => {
    const p = new Participants();
    const a = startedRoom();
    const b = startedRoom();

    p.join("ana", "s1", a, 0);
    p.join("ana", "s2", a, 0);
    p.join("bob", "s3", a, 0);
    p.join("eve", "s4", b, 0);

    expect(p.playersIn(a).sort()).toEqual(["ana", "bob"]);
    p.leave("bob", "s3", 1000);
    expect(p.playersIn(a)).toEqual(["ana"]);
  });
});
