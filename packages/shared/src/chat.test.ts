import { describe, expect, it } from "vitest";
import { MAX_CHAT_LENGTH, QUICK_CHATS, chatRecipients, chatTextFromMessage, wheelSlot } from "./chat";

const ps = [
  { id: "a", spectator: false },
  { id: "b", spectator: true },
  { id: "c", spectator: true },
];

describe("chat routing", () => {
  it("in a round, spectators reach only spectators", () => {
    expect(chatRecipients("b", ps, true).sort()).toEqual(["b", "c"]);
  });
  it("in a round, active players reach everyone", () => {
    expect(chatRecipients("a", ps, true)).toEqual(["a", "b", "c"]);
  });
  it("outside a round everyone hears everyone", () => {
    expect(chatRecipients("b", ps, false)).toEqual(["a", "b", "c"]);
  });
  it("unknown sender reaches nobody", () => expect(chatRecipients("z", ps, false)).toEqual([]));
});

describe("chat text", () => {
  it("trims, collapses whitespace and caps length", () => {
    expect(chatTextFromMessage({ text: "  hi   there " })).toBe("hi there");
    expect(chatTextFromMessage({ text: "x".repeat(999) })).toHaveLength(MAX_CHAT_LENGTH);
  });
  it("rejects junk and resolves quick-chat indexes", () => {
    expect(chatTextFromMessage(null)).toBe("");
    expect(chatTextFromMessage({ text: 5 })).toBe("");
    expect(chatTextFromMessage({ quick: 2 })).toBe(QUICK_CHATS[2]);
    expect(chatTextFromMessage({ quick: 99 })).toBe("");
  });
});

describe("wheelSlot", () => {
  it("maps stick directions to slots", () => {
    expect(wheelSlot(0, -1, 8)).toBe(0); // up
    expect(wheelSlot(1, 0, 8)).toBe(2); // right
    expect(wheelSlot(0, 1, 8)).toBe(4); // down
    expect(wheelSlot(-1, 0, 8)).toBe(6); // left
    expect(wheelSlot(0.1, 0.1, 8)).toBe(-1);
  });
});
