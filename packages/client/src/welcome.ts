import "./welcome.css";
import * as THREE from "three";
import { PLAYER_COLORS } from "@catchme/shared";
import { toonGradient } from "./toon";
import { BOUNCE_SECONDS, BOUNCE_STAGGER, bounceOutOffset, letterIdle } from "./welcome-rules";
import type { AudioEngine } from "./audio/engine";
import type { SwitchableMsaa } from "./msaa";

/** Block letters as polygons on a grid 6 tall (x grows right, y up). */
const GLYPHS: Record<string, { w: number; pts: Array<[number, number]> }> = {
  C: { w: 4, pts: [[0, 0], [4, 0], [4, 1.4], [1.4, 1.4], [1.4, 4.6], [4, 4.6], [4, 6], [0, 6]] },
  M: { w: 4, pts: [[0, 0], [1.3, 0], [1.3, 3.4], [2, 2.1], [2.7, 3.4], [2.7, 0], [4, 0], [4, 6], [2.9, 6], [2, 4.3], [1.1, 6], [0, 6]] },
  I: { w: 2.6, pts: [[0, 0], [2.6, 0], [2.6, 1.2], [1.9, 1.2], [1.9, 4.8], [2.6, 4.8], [2.6, 6], [0, 6], [0, 4.8], [0.7, 4.8], [0.7, 1.2], [0, 1.2]] },
  Y: { w: 4, pts: [[1.3, 0], [2.7, 0], [2.7, 2.4], [4, 6], [2.7, 6], [2, 3.8], [1.3, 6], [0, 6], [1.3, 2.4]] },
};
const WORD = "CMIYC";
/** One player color per letter: red, yellow, green, sky blue, orange. */
const LETTER_COLORS = [0, 2, 3, 4, 1].map((i) => PLAYER_COLORS[i]!);
const OUTLINE = 0x1d1b2e;
const GAP = 1.5;

function buildLetters(): { group: THREE.Group; letters: THREE.Group[]; dispose: () => void } {
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];
  const letters: THREE.Group[] = [];
  const total = [...WORD].reduce((w, ch) => w + GLYPHS[ch]!.w, 0) + GAP * (WORD.length - 1);
  let x = -total / 2;
  [...WORD].forEach((ch, i) => {
    const g = GLYPHS[ch]!;
    const shape = new THREE.Shape(g.pts.map(([px, py]) => new THREE.Vector2(px, py)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 3 });
    geo.center();
    const mat = new THREE.MeshToonMaterial({ color: LETTER_COLORS[i]!, gradientMap: toonGradient() });
    const outMat = new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide });
    const mesh = new THREE.Mesh(geo, mat);
    const outline = new THREE.Mesh(geo, outMat);
    outline.scale.setScalar(1.09);
    mesh.add(outline);
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.x = x + g.w / 2;
    x += g.w + GAP;
    group.add(holder);
    letters.push(holder);
    disposables.push(geo, mat, outMat);
  });
  return { group, letters, dispose: () => disposables.forEach((d) => d.dispose()) };
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Welcome {
  /** Resolves when the player enters (any key, click, tap or gamepad button). Already resolved when not shown. */
  entered: Promise<void>;
}

/**
 * Starts a slow flyover of the lobby stadium (it keeps running behind the start menu until the game's own
 * render loop takes over) and, when `show` is set, the 3D CMIYC letters with the "press any button" prompt.
 */
export function startWelcome(opts: { renderer: THREE.WebGLRenderer; msaa: SwitchableMsaa; scene: THREE.Scene; camera: THREE.PerspectiveCamera; audio: AudioEngine; show: boolean }): Welcome {
  const { renderer, scene, camera, audio, show } = opts;
  // The letters live in their own scene, drawn over the flyover so no stadium wall can cover them.
  const letterScene = new THREE.Scene();
  letterScene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 1.8));
  const letterSun = new THREE.DirectionalLight(0xffffff, 1.6);
  letterSun.position.set(-4, 8, 10);
  letterScene.add(letterSun);
  const letterCam = new THREE.PerspectiveCamera(camera.fov, camera.aspect, 0.1, 100);
  const onResize = () => {
    letterCam.aspect = innerWidth / innerHeight;
    letterCam.updateProjectionMatrix();
  };
  addEventListener("resize", onResize);
  let letters: ReturnType<typeof buildLetters> | undefined;
  let overlay: HTMLElement | undefined;
  let enteredAt = -1;
  let resolveEntered!: () => void;
  const entered = show ? new Promise<void>((r) => (resolveEntered = r)) : Promise.resolve();
  const noMotion = reduced();

  if (show) {
    letters = buildLetters();
    letters.group.position.set(0, 3.2, -24);
    letters.group.scale.setScalar(Math.min(1, (innerWidth / innerHeight) / 1.6));
    letterScene.add(letters.group);
    overlay = document.createElement("div");
    overlay.id = "welcome";
    overlay.innerHTML = `<div class="tagline">Catch Me If You Can</div><div class="press">Press any button</div>`;
    document.body.appendChild(overlay);
  }

  const enter = (e?: Event) => {
    if (enteredAt >= 0 || !show) return;
    enteredAt = performance.now() / 1000;
    removeEventListener("keydown", enter);
    removeEventListener("pointerdown", enter);
    removeEventListener("touchstart", enter);
    // The click that enters must not also lock the pointer to the canvas (that would trap the menu cursor).
    if (e?.type === "pointerdown" || e?.type === "touchstart") {
      const swallow = (c: Event) => c.stopPropagation();
      addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", swallow, { capture: true }), 600);
    }
    audio.unlock();
    audio.pop();
    overlay?.classList.add("leaving");
    setTimeout(() => overlay?.remove(), 450); // not tied to the render loop, which can be slow
    resolveEntered();
  };
  if (show) {
    addEventListener("keydown", enter);
    addEventListener("pointerdown", enter);
    addEventListener("touchstart", enter, { passive: true });
  }
  const padPressed = () => {
    for (const p of navigator.getGamepads?.() ?? []) if (p?.buttons.some((b) => b.pressed)) return true;
    return false;
  };

  const look = new THREE.Vector3();
  let lastDraw = -1;
  let drawCost = 0;
  renderer.setAnimationLoop((now) => {
    // At most 30 fps, and never more than a quarter of the time spent drawing: a slow flyover doesn't need
    // more, and the start menu must stay responsive on weak machines (and software rendering in tests).
    // With reduced motion nothing moves, so it redraws only now and then.
    if (now - lastDraw < (noMotion && enteredAt < 0 ? 400 : Math.max(30, drawCost * 3))) return;
    lastDraw = now;
    const drawStart = performance.now();
    const t = now / 1000;
    if (show && enteredAt < 0 && padPressed()) enter();
    // Slow orbit inside the stadium, looking a little ahead along the circle.
    const a = noMotion ? 0 : t * 0.08;
    camera.position.set(Math.cos(a) * 11, 6.5, Math.sin(a) * 11);
    look.set(Math.cos(a + 0.7) * 16, 3.5, Math.sin(a + 0.7) * 16);
    camera.lookAt(look);
    if (letters) {
      const since = enteredAt >= 0 ? t - enteredAt : -1;
      let gone = since >= 0;
      letters.letters.forEach((l, i) => {
        const idle = noMotion ? { y: 0, tilt: 0, turn: 0 } : letterIdle(i, t);
        const out = since >= 0 && !noMotion ? bounceOutOffset(since - i * BOUNCE_STAGGER) : 0;
        l.position.y = idle.y + out;
        if (noMotion && since >= 0) {
          // Reduced motion: the letters fade out in place instead of bouncing away.
          const fade = Math.max(0, 1 - since / 0.3);
          l.traverse((o) => {
            const m = (o as THREE.Mesh).material as THREE.Material | undefined;
            if (m) { m.transparent = true; m.opacity = fade; }
          });
          l.visible = fade > 0;
        }
        l.rotation.z = idle.tilt;
        l.rotation.y = idle.turn;
        if (since - (noMotion ? 0 : i * BOUNCE_STAGGER) < (noMotion ? 0.3 : BOUNCE_SECONDS)) gone = false;
      });
      if (gone) {
        letterScene.remove(letters.group);
        letters.dispose();
        letters = undefined;
        overlay?.remove();
      }
    }
    opts.msaa.draw(() => {
      renderer.autoClear = false;
      renderer.clear();
      renderer.render(scene, camera);
      if (letters) {
        renderer.clearDepth();
        renderer.render(letterScene, letterCam);
      }
      renderer.autoClear = true;
    });
    drawCost = performance.now() - drawStart;
  });
  return { entered };
}
