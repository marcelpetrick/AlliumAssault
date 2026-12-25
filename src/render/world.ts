// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
// Deep imports keep the barrel out of the bundle, so the side effect that teaches Scene to build a
// picking ray has to be asked for by name; without it clicking the map does nothing.
import '@babylonjs/core/Culling/ray';
import type { Game, GameEvent } from '../core/game';
import { WEAPONS } from '../core/weapons';
import { defined } from '../core/assert';
import { clamp } from '../core/math';
import { hashString } from '../core/rng';
import { PLATFORM_MAX_ANGLE } from '../core/terrain';
import { BuddyKit, BuddyView } from './buddyView';
import { Decorations } from './decorations';
import { Effects, STRIKE_CURSOR_Z, TELEPORT_CURSOR_Z } from './effects';
import { Environment } from './environment';
import { onViewRay } from './geometry';
import { PlatformView } from './platformView';
import { TerrainView } from './terrainView';
import type { Theme } from './themes';
import type { Quality } from './quality';

export type { Quality };

const MIN_DISTANCE = 12;
const MAX_DISTANCE = 85;

/** One Babylon scene presenting one match: world, characters, effects and camera director. */
export class World {
  readonly scene: Scene;
  readonly camera: FreeCamera;
  private readonly shadows: CascadedShadowGenerator | null = null;
  private readonly terrainView: TerrainView;
  private readonly platformView: PlatformView;
  private readonly environment: Environment;
  private readonly decorations: Decorations;
  private readonly effects: Effects;
  private readonly buddyViews = new Map<number, BuddyView>();
  private readonly marker: Mesh;
  private readonly markerMaterial: StandardMaterial;
  private readonly focus: Vector3;
  private readonly goal: { x: number; y: number };
  private distance = 80;
  private goalDistance = 30;
  private manualUntil = -1;
  /** Keep the camera on a fresh explosion for a moment, like Worms does. */
  private hold: { x: number; y: number; until: number } | null = null;
  /** Temporary zoom-out while a strike plays: the zoom to restore and the zoom that was forced. */
  private strikeView: { distance: number; forced: number; until: number } | null = null;
  /** World point under the mouse, for the air strike cursor and the platform preview. */
  private pointer: { x: number; y: number } | null = null;
  /** Where the mouse is in CSS pixels, so the world point can be taken again when the camera moves. */
  private pointerCss: { x: number; y: number } | null = null;
  /** Tilt of the next platform, turned by the mouse wheel while one is being placed. */
  platformAngle = 0;
  private shakeAmount = 0;
  private time = 0;

  constructor(
    engine: AbstractEngine,
    readonly game: Game,
    readonly theme: Theme,
    /** The budget this scene was built with; it cannot change without rebuilding the scene. */
    readonly quality: Quality,
  ) {
    const scene = new Scene(engine);
    this.scene = scene;
    scene.clearColor = Color4.FromColor3(theme.skyHorizon, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = theme.fogDensity;
    scene.fogColor = theme.fog;

    const t = game.terrain;
    this.focus = new Vector3(t.width / 2, t.height * 0.4, 0);
    this.goal = { x: this.focus.x, y: this.focus.y };
    this.camera = new FreeCamera('camera', new Vector3(this.focus.x, this.focus.y, -this.distance), scene);
    this.camera.fov = 0.72;
    this.camera.minZ = 0.3;
    this.camera.maxZ = 2500;
    this.camera.inputs.clear();

    const hemi = new HemisphericLight('ambient', new Vector3(0.2, 1, -0.4), scene);
    hemi.diffuse = theme.ambientSky;
    hemi.groundColor = theme.ambientGround;
    hemi.intensity = theme.ambientIntensity;
    hemi.specular = Color3.Black();

    const sunDir = new Vector3(...theme.sunDirection).normalize();
    const sun = new DirectionalLight('sun', sunDir, scene);
    sun.diffuse = theme.sunColor;
    sun.intensity = theme.sunIntensity;
    sun.position = new Vector3(t.width / 2, t.height / 2, 0).subtract(sunDir.scale(150));

    if (quality === 'high') {
      const csm = new CascadedShadowGenerator(2048, sun);
      csm.numCascades = 3;
      csm.lambda = 0.85;
      csm.shadowMaxZ = 150;
      csm.stabilizeCascades = true;
      csm.usePercentageCloserFiltering = true;
      csm.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
      csm.darkness = 0.3;
      csm.normalBias = 0.02;
      this.shadows = csm;
    }
    const addCaster = (mesh: Mesh) => this.shadows?.addShadowCaster(mesh, false);

    this.environment = new Environment(scene, theme, t.width, t.waterLevel);
    this.terrainView = new TerrainView(scene, t, theme, addCaster);
    this.platformView = new PlatformView(scene, t, addCaster);
    this.decorations = new Decorations(scene, t, theme, hashString(game.config.seed));

    const kit = new BuddyKit(scene);
    for (const b of game.buddies) {
      const color = Color3.FromHexString(game.teams[b.team].config.color);
      this.buddyViews.set(b.id, new BuddyView(scene, b, kit, color, addCaster));
    }

    this.marker = MeshBuilder.CreateCylinder('marker', { height: 0.55, diameterTop: 0.5, diameterBottom: 0, tessellation: 4 }, scene);
    this.markerMaterial = new StandardMaterial('markerMat', scene);
    this.marker.material = this.markerMaterial;
    this.marker.isPickable = false;

    // Only explicitly registered meshes glow, so emissive scenery stays crisp.
    const glow = new GlowLayer('glow', scene, { blurKernelSize: 32, mainTextureRatio: 0.5 });
    glow.intensity = 0.8;
    glow.addIncludedOnlyMesh(this.marker);
    this.effects = new Effects(
      scene,
      (amount) => (this.shakeAmount = Math.max(this.shakeAmount, amount)),
      (mesh) => {
        glow.addIncludedOnlyMesh(mesh);
      },
    );
    const pipeline = new DefaultRenderingPipeline('post', quality === 'high', scene, [this.camera]);
    pipeline.fxaaEnabled = true;
    pipeline.bloomEnabled = quality === 'high';
    pipeline.bloomThreshold = 0.8;
    pipeline.bloomWeight = 0.3;
    pipeline.bloomKernel = 64;
    pipeline.bloomScale = 0.5;
    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.imageProcessing.exposure = theme.exposure;
    pipeline.imageProcessing.contrast = 1.12;
    pipeline.imageProcessing.vignetteEnabled = true;
    pipeline.imageProcessing.vignetteWeight = 1.4;
    pipeline.imageProcessing.vignetteColor = new Color4(0, 0, 0, 0);
    // No MSAA on top of FXAA: multisampling the whole scene target measured at over a third of the
    // frame cost while FXAA already smooths the same edges.
  }

  handleEvents(events: GameEvent[]): void {
    let crateArrived: { x: number; y: number } | null = null;
    let waterRose: { x: number; y: number } | null = null;
    for (const e of events) {
      switch (e.type) {
        case 'explosion':
          this.effects.explosion(e.x, e.y, e.radius, this.theme.dirt, this.groundShare(e.x, e.y, e.radius));
          this.decorations.clearAround(e.x, e.y, e.radius);
          if (e.radius > 1.5) this.hold = { x: e.x, y: e.y, until: this.time + 1.8 };
          break;
        case 'shot':
          this.effects.tracer(e.x0, e.y0, e.x1, e.y1);
          if (WEAPONS[e.weapon].look.muzzleEveryShot) this.effects.muzzle(e.x0, e.y0);
          break;
        case 'fire':
          if (WEAPONS[e.weapon].look.muzzle) this.effects.muzzle(e.x, e.y);
          break;
        case 'punch':
          this.effects.punch(e.x, e.y);
          if (WEAPONS[e.weapon].look.followHit) this.hold = { x: e.x + e.dx * 8, y: e.y + 3, until: this.time + 0.6 };
          break;
        case 'splash':
          this.effects.splash(e.x, e.y);
          break;
        case 'land':
          this.buddyViews.get(e.buddy)?.onLand(e.speed);
          break;
        case 'damage':
          this.buddyViews.get(e.buddy)?.onHurt();
          break;
        case 'airstrike': {
          if (e.plane) this.effects.plane(e.startX, e.altitude, e.dir, e.speed);
          this.hold = { x: e.target, y: e.ground + (e.altitude - e.ground) * 0.3, until: this.time + 4.5 };
          const previous = this.strikeView?.distance ?? this.goalDistance;
          this.goalDistance = Math.max(this.goalDistance, 44);
          this.strikeView = { distance: previous, forced: this.goalDistance, until: this.time + 4.5 };
          break;
        }
        case 'ignite':
          this.effects.ignite(e.x, e.y);
          this.decorations.clearAround(e.x, e.y, 2);
          this.hold = { x: e.x, y: e.y + 1, until: this.time + 2.5 };
          break;
        case 'panic': {
          const panicking = this.game.buddies.find((b) => b.id === e.buddy);
          this.buddyViews.get(e.buddy)?.onPanic(e.seconds);
          if (panicking) this.hold = { x: panicking.body.x, y: panicking.body.y, until: this.time + 1 };
          break;
        }
        case 'scorch':
          this.buddyViews.get(e.buddy)?.onHurt();
          break;
        case 'teleport':
          this.effects.teleport(e.fromX, e.fromY);
          this.effects.teleport(e.x, e.y);
          this.hold = { x: e.x, y: e.y, until: this.time + 1.2 };
          break;
        case 'crateSpawn':
          this.effects.teleport(e.x, e.y);
          crateArrived = { x: e.x, y: e.y };
          break;
        case 'cratePickup': {
          const finder = this.game.buddies.find((b) => b.id === e.buddy);
          if (finder) this.effects.pickup(finder.body.x, finder.body.y + 0.5, e.kind === 'health');
          break;
        }
        case 'waterRise':
          waterRose = { x: e.x, y: e.level };
          break;
        case 'turnStart':
          this.manualUntil = -1;
          this.hold = null;
          break;
      }
    }
    // Show what changed during the turn intro, after turnStart reset the camera: the water that
    // just climbed first, then a freshly teleported crate, which is the later half of the intro.
    const attention = crateArrived ?? (waterRose ? { x: waterRose.x, y: waterRose.y + 2 } : null);
    if (attention) {
      this.hold = { x: attention.x, y: attention.y, until: this.time + this.game.introTime };
      this.manualUntil = -1;
    }
  }

  /**
   * How much ground a blast found around it, 0 to 1. The crater is already carved by the time the
   * event arrives, so this samples two rings just outside it: a blast in mid-air finds nothing, one
   * on a hillside finds about half, one buried in rock finds it all.
   */
  private groundShare(x: number, y: number, radius: number): number {
    const t = this.game.terrain;
    const rings = [radius + 0.4, radius + 1.2];
    const steps = 8;
    let solid = 0;
    for (const reach of rings) {
      for (let k = 0; k < steps; k++) {
        const angle = (k / steps) * Math.PI * 2;
        if (t.isSolid(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)) solid++;
      }
    }
    return solid / (rings.length * steps);
  }

  update(dt: number): void {
    this.time += dt;
    const g = this.game;
    this.terrainView.update();
    for (const view of this.buddyViews.values()) view.update(g, dt, this.time);

    const active = g.activeBuddy;
    const marked = active?.alive && (g.phase === 'turnStart' || g.phase === 'aiming') ? active : null;
    this.marker.setEnabled(marked !== null);
    if (marked) {
      this.markerMaterial.emissiveColor = Color3.FromHexString(g.teams[marked.team].config.color).scale(0.8);
      this.marker.position.set(marked.body.x, marked.body.y + 2.35 + Math.sin(this.time * 5) * 0.18, 0);
      this.marker.rotation.y = this.time * 2.5;
    }

    this.effects.syncProjectiles(g, dt);
    this.effects.syncSheep(g);
    this.effects.syncFlyer(g, this.time);
    this.effects.syncCrates(g, dt);
    this.effects.syncMines(g, this.time);
    this.effects.syncRope(g);
    this.effects.syncGraves(g, dt);
    this.effects.updateTorch(g, this.time);
    this.effects.updateJetpack(g, this.time);
    this.effects.updateDrill(g, this.theme.dirt);
    this.effects.updateFlames(g, this.time);
    if (this.strikeView && this.time > this.strikeView.until) {
      // Only undo the forced zoom; if the player zoomed in the meantime, keep their choice.
      if (this.goalDistance === this.strikeView.forced) this.goalDistance = this.strikeView.distance;
      this.strikeView = null;
    }
    this.effects.updateAim(g, this.time);
    this.effects.update(dt);
    this.updateCamera(dt);
    // Everything the mouse points at is placed after the camera has moved, or it lags a frame behind.
    this.refreshPointer();
    this.updatePlatforms();
    this.updateCursors();
    this.environment.update(this.time, this.camera.position, dt, g.terrain.waterLevel);
  }

  /** Put the two map cursors where the mouse is, on the ray rather than on the plane. */
  private updateCursors(): void {
    const g = this.game;
    const aiming = g.phase === 'aiming' && g.isHumanTurn;
    const targeting = aiming && WEAPONS[g.weapon].kind === 'strike';
    const locked = aiming && WEAPONS[g.weapon].homing ? g.buddies.find((b) => b.id === g.homingTarget && b.alive && b.hp > 0)?.body : null;
    this.effects.setStrikeCursor(locked ?? (targeting ? this.markerAt(STRIKE_CURSOR_Z) : null), this.time);
    const beaming = aiming && WEAPONS[g.weapon].kind === 'teleport' ? this.pointer : null;
    this.effects.setTeleportCursor(beaming && this.markerAt(TELEPORT_CURSOR_Z), beaming !== null && g.canTeleportTo(beaming.x, beaming.y), this.time);
  }

  render(): void {
    this.scene.render();
  }

  /** Pan by CSS pixels; the camera stops auto-following for a few seconds. */
  pan(dx: number, dy: number): void {
    const engine = this.scene.getEngine();
    // The drag is in CSS pixels: one of them covers several rendered ones on a high-density screen.
    const cssHeight = engine.getRenderHeight() * engine.getHardwareScalingLevel();
    const perPixel = (2 * this.distance * Math.tan(this.camera.fov / 2)) / cssHeight;
    this.goal.x -= dx * perPixel;
    this.goal.y += dy * perPixel;
    this.manualUntil = this.time + 4;
  }

  zoom(delta: number): void {
    this.goalDistance = clamp(this.goalDistance * (1 + delta * 0.0012), MIN_DISTANCE, MAX_DISTANCE);
  }

  /** Camera distance the zoom is easing towards (for tests). */
  get zoomDistance(): number {
    return this.goalDistance;
  }

  /** World point the camera is centred on (for tests). */
  get focusPoint(): { x: number; y: number } {
    return { x: this.focus.x, y: this.focus.y };
  }

  /** CSS pixels relative to the canvas → point on the gameplay plane (z = 0). */
  pick(cssX: number, cssY: number): { x: number; y: number } | null {
    const engine = this.scene.getEngine();
    const canvas = defined(engine.getRenderingCanvas(), 'rendering canvas');
    const px = (cssX * engine.getRenderWidth()) / canvas.clientWidth;
    const py = (cssY * engine.getRenderHeight()) / canvas.clientHeight;
    const ray = this.scene.createPickingRay(px, py, Matrix.Identity(), this.camera);
    if (Math.abs(ray.direction.z) < 1e-6) return null;
    const t = -ray.origin.z / ray.direction.z;
    if (t <= 0) return null;
    return { x: ray.origin.x + ray.direction.x * t, y: ray.origin.y + ray.direction.y * t };
  }

  /** The preview follows the mouse only while a human is placing a board. */
  private updatePlatforms(): void {
    const g = this.game;
    const placing = this.pointer && g.isHumanTurn && g.phase === 'aiming' && WEAPONS[g.weapon].kind === 'platform';
    if (!placing) {
      this.platformView.update(null, []);
      return;
    }
    const occupied = [...g.buddies.filter((b) => b.alive).map((b) => b.body), ...g.crates.map((c) => c.body), ...g.mines.map((m) => m.body)];
    this.platformView.update({ ...defined(this.pointer, 'pointer'), angle: this.platformAngle }, occupied);
  }

  /** Tilt the next board by a wheel notch, up to the placement limit. */
  rotatePlatform(delta: number): void {
    this.platformAngle = clamp(this.platformAngle + Math.sign(delta) * 0.08, -PLATFORM_MAX_ANGLE, PLATFORM_MAX_ANGLE);
  }

  /** Track the mouse for the air strike cursor; null when it left the canvas. */
  setPointer(cssX: number | null, cssY = 0): void {
    this.pointerCss = cssX === null ? null : { x: cssX, y: cssY };
    this.pointer = cssX === null ? null : this.pick(cssX, cssY);
  }

  /**
   * Take the world point under the mouse again. The camera eases towards its target every frame, so
   * the answer from the last mouse move is stale as soon as it stops moving: without this the
   * crosshair slides away from the cursor whenever the view pans, and only snaps back on a wiggle.
   */
  private refreshPointer(): void {
    if (this.pointerCss) this.pointer = this.pick(this.pointerCss.x, this.pointerCss.y);
  }

  /**
   * Where to draw a cursor that must sit under the mouse while being pulled `z` towards the camera
   * to clear the terrain. The click still lands on the gameplay plane at `this.pointer`; only the
   * marker travels along the view ray, which is what keeps the two in the same place on screen.
   */
  private markerAt(z: number): { x: number; y: number } | null {
    return this.pointer && onViewRay(this.camera.globalPosition, this.pointer, z);
  }

  /**
   * Where the strike crosshair actually lands on screen, in CSS pixels. Only the browser suite can
   * answer whether the marker is under the mouse, and it needs the real projection of the real
   * mesh to do it — not the point the click will use.
   */
  strikeCursorScreen(): { x: number; y: number } | null {
    const at = this.effects.strikeCursorAt();
    return at && this.project(at.x, at.y, at.z);
  }

  /** World position → CSS pixels relative to the canvas, or null when behind the camera. */
  project(x: number, y: number, z = 0): { x: number; y: number } | null {
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const p = Vector3.Project(new Vector3(x, y, z), Matrix.IdentityReadOnly, this.camera.getTransformationMatrix(), this.camera.viewport.toGlobal(w, h));
    if (p.z < 0 || p.z > 1) return null;
    const canvas = defined(engine.getRenderingCanvas(), 'rendering canvas');
    return { x: (p.x * canvas.clientWidth) / w, y: (p.y * canvas.clientHeight) / h };
  }

  dispose(): void {
    this.terrainView.dispose();
    this.platformView.dispose();
    this.decorations.dispose();
    this.environment.dispose();
    this.scene.dispose();
  }

  private cameraTarget(): { x: number; y: number; fast: boolean } | null {
    const g = this.game;
    const p = g.projectiles.at(0) ?? g.sheep?.body ?? g.flyer;
    if (p) return { x: p.x, y: p.y, fast: true };
    if (this.hold && this.time < this.hold.until) return { x: this.hold.x, y: this.hold.y, fast: true };
    if (g.phase === 'settling' || g.phase === 'deaths' || g.phase === 'gameOver') {
      const doomed = g.buddies.find((b) => b.alive && b.hp <= 0);
      if (g.phase === 'deaths' && doomed) return { x: doomed.body.x, y: doomed.body.y, fast: false };
      let fastest = null;
      let speed = 2;
      for (const b of g.buddies) {
        const s = Math.hypot(b.body.vx, b.body.vy);
        if (b.alive && s > speed) {
          speed = s;
          fastest = b;
        }
      }
      if (fastest) return { x: fastest.body.x, y: fastest.body.y, fast: true };
      return null;
    }
    const a = g.activeBuddy;
    return a ? { x: a.body.x, y: a.body.y, fast: false } : null;
  }

  private updateCamera(dt: number): void {
    const t = this.game.terrain;
    const target = this.cameraTarget();
    if (target && this.time > this.manualUntil) {
      this.goal.x = target.x;
      this.goal.y = target.y;
    }
    this.goal.x = clamp(this.goal.x, -5, t.width + 5);
    this.goal.y = clamp(this.goal.y, t.waterLevel + 3, t.height + 10);
    const rate = target?.fast ? 5 : 3;
    const k = 1 - Math.exp(-dt * rate);
    this.focus.x += (this.goal.x - this.focus.x) * k;
    this.focus.y += (this.goal.y - this.focus.y) * k;
    this.distance += (this.goalDistance - this.distance) * (1 - Math.exp(-dt * 2.5));

    this.shakeAmount *= Math.exp(-dt * 7);
    const sx = (Math.random() - 0.5) * this.shakeAmount;
    const sy = (Math.random() - 0.5) * this.shakeAmount;
    this.camera.position.set(this.focus.x + sx, this.focus.y + this.distance * 0.2 + sy, -this.distance);
    this.camera.setTarget(new Vector3(this.focus.x + sx * 0.5, this.focus.y + 1 + sy * 0.5, 0));
  }
}
