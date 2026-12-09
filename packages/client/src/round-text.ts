export const formatClock = (seconds: number) => {
  const s = Math.ceil(Math.max(0, seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Text for the round result from this player's point of view. */
export function resultText(winner: string, role: string): string {
  if (winner === "none") return "Round over: the chaser left";
  if (winner === "chaser") return role === "chaser" ? "You caught everyone! Chaser wins" : "Chaser wins";
  return role === "chaser" ? "Time's up! Runners win" : role === "runner" ? "You survived! Runners win" : "Runners win";
}

/** The banner's role line. A caught runner is out of play, so they are told so instead of "Run!". */
export function roleText(role: string, caught: boolean): string {
  if (caught || role === "spectator") return caught ? "Caught! Spectating" : "Spectating";
  return role === "chaser" ? "You are the CHASER" : role === "runner" ? "Run!" : "";
}
