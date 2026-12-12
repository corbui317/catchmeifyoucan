import { describe, expect, it } from "vitest";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, generateRoomCode, isRoomCode, normalizeRoomCode } from "./room-code";

describe("room codes", () => {
  it("generates 6 letters from the alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const c = generateRoomCode();
      expect(c).toHaveLength(ROOM_CODE_LENGTH);
      expect([...c].every((ch) => ROOM_CODE_ALPHABET.includes(ch))).toBe(true);
    }
  });
  it("has no look-alike letters", () => {
    for (const bad of "ILO01") expect(ROOM_CODE_ALPHABET).not.toContain(bad);
  });
  it("covers the whole alphabet at both ends of the random range", () => {
    expect(generateRoomCode(() => 0)).toBe("AAAAAA");
    expect(generateRoomCode(() => 0.999999)).toBe("ZZZZZZ");
  });
  it("normalizes case and whitespace", () => {
    expect(normalizeRoomCode("abcdef")).toBe("ABCDEF");
    expect(normalizeRoomCode("  abc def \n")).toBe("ABCDEF");
    expect(normalizeRoomCode("abc-def")).toBe("ABCDEF");
  });
  it("extracts the code from invite links", () => {
    expect(normalizeRoomCode("https://game.example/play/#room=abcdef")).toBe("ABCDEF");
    expect(normalizeRoomCode("http://localhost:5173/#room=KMNPQR&x=1")).toBe("KMNPQR");
    expect(normalizeRoomCode("#room=abcdef")).toBe("ABCDEF");
  });
  it("rejects bad input", () => {
    for (const bad of ["", "   ", "abcde", "abcdefg", "abc0ef", "abcdIf", "ab!def", "https://x/#room=", "https://x/#room=short", "https://x/#room=%E0%A4%A"])
      expect(normalizeRoomCode(bad)).toBeNull();
    expect(isRoomCode("abcdef")).toBe(false);
    expect(isRoomCode("ABCDEF")).toBe(true);
  });
});
