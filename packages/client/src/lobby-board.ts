import * as THREE from "three";
import { STADIUM } from "@catchme/shared";

export interface BoardPlayer {
  nickname: string;
  color: string;
  score: number;
  lastRoundScore: number;
}

export interface BoardRow {
  text: string;
  color: string;
}

/** Rows for the lobby scoreboard: best score first once a round has been played, else join order. */
export function boardRows(players: BoardPlayer[], roundsPlayed: number): BoardRow[] {
  const rows = [...players];
  if (roundsPlayed > 0) rows.sort((a, b) => b.score - a.score);
  return rows.map((p) => ({
    color: p.color,
    text: roundsPlayed > 0 ? `${p.nickname}  ${p.score}${p.lastRoundScore ? `  (+${p.lastRoundScore})` : ""}` : p.nickname,
  }));
}

export function boardTitle(roundsPlayed: number): string {
  return roundsPlayed > 0 ? `Scoreboard: round ${roundsPlayed}` : "Waiting for players";
}

/**
 * Where the scoreboard hangs: on the inside of the west (-x) end fence, the end opposite the practice
 * props, its top edge level with the fence top and its face turned to the field.
 */
export const BOARD_SIZE = { width: 14, height: 10.5, depth: 0.6 } as const;
export const BOARD_PLACEMENT = {
  x: -(STADIUM.halfLength - STADIUM.wallThickness - BOARD_SIZE.depth / 2),
  /** Height of the screen's centre. */
  y: STADIUM.wallHeight - BOARD_SIZE.height / 2,
  z: 0,
  /** Turns the screen's +z face toward +x, the field. */
  rotationY: Math.PI / 2,
} as const;

const W = 512;
const H = 384;

/** The big scoreboard screen hung on the west end fence, facing the field. Redraw with `update`. */
export class LobbyBoard {
  readonly root = new THREE.Group();
  private readonly canvas = document.createElement("canvas");
  private readonly texture: THREE.CanvasTexture;

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    const { width, height, depth } = BOARD_SIZE;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.4, height - 0.4), new THREE.MeshBasicMaterial({ map: this.texture }));
    face.position.z = depth / 2 + 0.01;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), new THREE.MeshToonMaterial({ color: 0x1b1b2f }));
    this.root.add(frame, face);
    this.root.position.set(BOARD_PLACEMENT.x, BOARD_PLACEMENT.y, BOARD_PLACEMENT.z);
    this.root.rotation.y = BOARD_PLACEMENT.rotationY;
    this.update([], 0);
  }

  update(players: BoardPlayer[], roundsPlayed: number) {
    const g = this.canvas.getContext("2d");
    if (!g) return;
    g.fillStyle = "#fffbe6";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#1b1b2f";
    g.font = "bold 36px sans-serif";
    g.textBaseline = "top";
    g.fillText(boardTitle(roundsPlayed), 24, 18);
    g.font = "28px sans-serif";
    boardRows(players, roundsPlayed).slice(0, 8).forEach((row, i) => {
      const y = 76 + i * 36;
      g.fillStyle = row.color;
      g.fillRect(24, y + 4, 22, 22);
      g.fillStyle = "#1b1b2f";
      g.fillText(row.text, 60, y);
    });
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
