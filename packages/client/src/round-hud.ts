import { formatClock, resultText } from "./round-text";

const banner = document.getElementById("banner")!;
const countdown = document.getElementById("countdown")!;
const result = document.getElementById("result")!;
const dim = document.getElementById("dim")!;

export interface RoundView {
  phase: string;
  headstartLeft: number;
  timeLeft: number;
  winner: string;
}

/** Draw countdown, timer, role hint, dimming and result for the current round state. */
export function renderRoundHud(s: RoundView, role: string) {
  const inRound = s.phase === "headstart" || s.phase === "running";
  const frozen = s.phase === "headstart" && role === "chaser";
  dim.style.opacity = frozen ? "0.85" : "0";
  countdown.textContent = s.phase === "headstart" ? String(Math.max(1, Math.ceil(s.headstartLeft))) : "";
  const roleText = role === "chaser" ? "You are the CHASER" : role === "runner" ? "Run!" : role === "spectator" ? "Spectating" : "";
  banner.textContent =
    s.phase === "headstart"
      ? `${roleText}${role === "chaser" ? " (frozen while runners scatter)" : ""}`
      : inRound
        ? `${formatClock(s.timeLeft)}  ${roleText}`
        : "";
  result.textContent = s.phase === "ended" ? resultText(s.winner, role) : "";
}
