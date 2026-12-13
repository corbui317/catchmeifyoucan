import { cardinalMark, type CompassIcon } from "./hud-rules";

const W = 480, H = 44;
const canvas = document.getElementById("compass") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
canvas.width = W;
canvas.height = H;

// Headings clockwise from north (-z).
const CARDINALS: [string, number][] = [["N", 0], ["E", Math.PI / 2], ["S", Math.PI], ["W", -Math.PI / 2]];
const PAD = 14;
const barX = (t: number) => PAD + t * (W - 2 * PAD);

/** Draw the compass bar for camera `yaw` with runner icons. Chaser only; hide the canvas otherwise. */
export function drawCompass(yaw: number, icons: CompassIcon[]) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 10);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 2;
  ctx.font = "700 14px Fredoka, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [label, heading] of CARDINALS) {
    const t = cardinalMark(yaw, heading);
    if (t === null) continue;
    const x = barX(t);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 8);
    ctx.stroke();
    ctx.fillText(label, x, 18);
  }
  for (const ic of icons) {
    const x = barX(ic.t), y = 31;
    ctx.fillStyle = ic.color;
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ic.pinned) {
      const d = ic.t === 0 ? -1 : 1; // arrow points toward the end it is pinned to
      ctx.moveTo(x + d * 7, y);
      ctx.lineTo(x - d * 5, y - 7);
      ctx.lineTo(x - d * 5, y + 7);
      ctx.closePath();
    } else {
      ctx.arc(x, y, 6, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
  }
}

export function setCompassVisible(visible: boolean) {
  canvas.style.display = visible ? "block" : "none";
}
