import * as THREE from "three";

/**
 * Antialiasing that can be switched without a reload. A canvas's own antialias flag is fixed when it is made,
 * so the canvas is made without it; when this is on, each frame is drawn into a multisampled buffer and then
 * copied to the screen.
 */
export class SwitchableMsaa {
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly size = new THREE.Vector2();
  private readonly copy = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false });
  private readonly copyScene = new THREE.Scene();
  private readonly copyCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copy);
    quad.frustumCulled = false;
    this.copyScene.add(quad);
  }

  get enabled() {
    return this.target !== null;
  }

  set enabled(on: boolean) {
    if (on === this.enabled) return;
    if (on) {
      // Half floats: the buffer holds linear colour, which bands in 8 bits; the copy converts it for the screen.
      this.target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
    } else {
      this.target!.dispose();
      this.target = null;
    }
    this.copy.map = this.target?.texture ?? null;
    this.copy.needsUpdate = true;
  }

  /** Run `draw` (any renderer.render / clear calls) so that it ends up on screen, antialiased when enabled. */
  draw(draw: () => void) {
    const t = this.target;
    if (!t) return draw();
    this.renderer.getDrawingBufferSize(this.size);
    if (t.width !== this.size.x || t.height !== this.size.y) t.setSize(this.size.x, this.size.y);
    this.renderer.setRenderTarget(t);
    draw();
    this.renderer.setRenderTarget(null);
    const autoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;
    this.renderer.render(this.copyScene, this.copyCamera);
    this.renderer.autoClear = autoClear;
  }
}
