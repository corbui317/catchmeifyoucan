export const MAX_CHAT_LENGTH = 200;
/** Server drops a player's chat beyond this many messages per window. */
export const CHAT_RATE_LIMIT = { messages: 5, windowMs: 5000 } as const;

/** Preset messages for players without a keyboard. Index is what travels over the wire. */
export const QUICK_CHATS = [
  "Nice one!", "Good game!", "Watch out!", "Behind you!",
  "Over here!", "Help!", "Oops!", "Thanks!",
] as const;

/** Untrusted text to a safe chat line, or "" if there is nothing to send. */
export const sanitizeChatText = (v: unknown): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_CHAT_LENGTH) : "";

/** Untrusted chat message (typed text or a quick-chat index) to its final text, or "". */
export function chatTextFromMessage(m: unknown): string {
  const msg = (m ?? {}) as { text?: unknown; quick?: unknown };
  if (typeof msg.quick === "number") return QUICK_CHATS[msg.quick] ?? "";
  return sanitizeChatText(msg.text);
}

export interface ChatParticipant {
  id: string;
  /** Knocked down or joined mid-round: out of play. */
  spectator: boolean;
}

/**
 * Who receives a message. During a round, spectators talk only to spectators; everyone else
 * (and everyone in the lobby or between rounds) is heard by all.
 */
export function chatRecipients(senderId: string, players: readonly ChatParticipant[], inRound: boolean): string[] {
  const sender = players.find((p) => p.id === senderId);
  if (!sender) return [];
  const restricted = inRound && sender.spectator;
  return players.filter((p) => !restricted || p.spectator).map((p) => p.id);
}

/** Pick one of `n` wheel slots (slot 0 straight up, clockwise) from a stick; -1 inside the deadzone. */
export function wheelSlot(x: number, y: number, n: number, deadzone = 0.5): number {
  if (Math.hypot(x, y) < deadzone) return -1;
  const angle = (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
  return Math.round(angle / ((2 * Math.PI) / n)) % n;
}
