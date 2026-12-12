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

const W = 512;
const H = 384;

/** The big scoreboard standing at the edge of the lobby room, facing the middle. Redraw with `update`. */
export class LobbyBoard {
  readonly root = new THREE.Group();
  private readonly canvas = document.createElement("canvas");
  private readonly texture: THREE.CanvasTexture;

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), new THREE.MeshBasicMaterial({ map: this.texture }));
    face.position.set(0, 5, 0.31);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(8.4, 6.4, 0.6), new THREE.MeshToonMaterial({ color: 0x1b1b2f }));
    frame.position.set(0, 5, 0);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.6), new THREE.MeshToonMaterial({ color: 0x1b1b2f }));
    legs.position.set(0, 1, 0);
    this.root.add(frame, face, legs);
    // Against the west end fence, turned to face the field.
    this.root.position.set(-(STADIUM.halfLength - STADIUM.wallThickness - 0.5), 0, 0);
    this.root.rotation.y = Math.PI / 2;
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
