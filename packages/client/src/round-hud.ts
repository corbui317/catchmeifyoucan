import { formatClock, resultText, roleText as roleLine } from "./round-text";
import { inRound } from "./hud-rules";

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
export function renderRoundHud(s: RoundView, role: string, caught = false) {
  const roundOn = inRound(s.phase);
  const frozen = s.phase === "headstart" && role === "chaser";
  dim.style.opacity = frozen ? "0.85" : "0";
  countdown.textContent = s.phase === "headstart" ? String(Math.max(1, Math.ceil(s.headstartLeft))) : "";
  const roleText = roleLine(role, caught);
  banner.textContent =
    s.phase === "headstart"
      ? `${roleText}${role === "chaser" ? " (frozen while runners scatter)" : ""}`
      : roundOn
        ? `${formatClock(s.timeLeft)}  ${roleText}`
        : "";
  result.textContent = s.phase === "ended" ? resultText(s.winner, role) : "";
}
