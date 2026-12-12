/** Room codes: 6 letters from an alphabet without look-alikes (no I, O, L; letters only so they read aloud easily). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const ROOM_CODE_LENGTH = 6;

/** A fresh random code. `random` returns [0, 1) and is injectable for tests. */
export function generateRoomCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  return code;
}

export const isRoomCode = (s: string): boolean => new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`).test(s);

/**
 * Turns what a player typed or pasted (a code in any case, with spaces, or a whole invite link
 * such as `https://host/#room=abcdef`) into a canonical code, or null when it is not one.
 */
export function normalizeRoomCode(input: string): string | null {
  let text = String(input ?? "").trim();
  const fromLink = /[#?&]room=([^&#\s]*)/i.exec(text);
  if (fromLink) {
    try {
      text = decodeURIComponent(fromLink[1]!);
    } catch {
      return null;
    }
  }
  const code = text.replace(/[\s-]+/g, "").toUpperCase();
  return isRoomCode(code) ? code : null;
}
