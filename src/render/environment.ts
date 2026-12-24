// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Scene } from '@babylonjs/core/scene';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
// Installs the thin-instance methods on Mesh; without it every scattered prop is silently dropped.
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { createNoise2D } from 'simplex-noise';
import { defined } from '../core/assert';
import { mulberry32 } from '../core/rng';
import { dryScatter, drownedBy, gridSurface } from './geometry';
import type { Theme } from './themes';

/** How far a scattered tree is sunk into the hill so its trunk does not float above the surface. */
const TREE_SINK = 0.3;
/** Dry ground a tree needs under it: enough that it reads as standing on land, not paddling in it. */
const TREE_CLEARANCE = 1.2;

const SKY_VERTEX = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

const SKY_FRAGMENT = `
precision highp float;
varying vec3 vDir;
uniform vec3 top;
uniform vec3 horizon;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float stars;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
void main() {
  vec3 d = normalize(vDir);
  float t = clamp(d.y * 1.5 + 0.08, 0.0, 1.0);
  vec3 col = mix(horizon, top, pow(t, 0.65));
  float s = max(dot(d, -sunDir), 0.0);
  col += sunColor * (pow(s, 900.0) * 4.0 + pow(s, 60.0) * 0.35 + pow(s, 6.0) * 0.18);
  if (stars > 0.5) {
    float h = hash(floor(d * 260.0));
    col += vec3(step(0.9965, h)) * smoothstep(0.02, 0.35, d.y) * (0.6 + 0.4 * hash(floor(d * 97.0)));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const WATER_VERTEX = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
uniform float time;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  float a = wp.x * 0.33 + time * 1.1;
  float b = wp.z * 0.45 + wp.x * 0.12 + time * 1.6;
  wp.y += sin(a) * 0.13 + sin(b) * 0.09;
  float dx = cos(a) * 0.13 * 0.33 + cos(b) * 0.09 * 0.12;
  float dz = cos(b) * 0.09 * 0.45;
  vNormal = normalize(vec3(-dx, 1.0, -dz));
  vPos = wp.xyz;
  gl_Position = viewProjection * wp;
}`;

const WATER_FRAGMENT = `
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
uniform vec3 eye;
uniform vec3 shallow;
uniform vec3 deep;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float time;
void main() {
  vec3 v = normalize(eye - vPos);
  vec3 n = normalize(vNormal + vec3(sin(vPos.x * 1.9 + time * 2.1) * 0.05, 0.0, cos(vPos.z * 1.6 - time * 1.7) * 0.05));
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 col = mix(shallow, deep, clamp(0.3 + fres * 0.9, 0.0, 1.0));
  vec3 h = normalize(v - sunDir);
  col += sunColor * pow(max(dot(n, h), 0.0), 140.0) * 1.6;
  float sparkle = step(0.985, fract(sin(dot(floor(vPos.xz * 3.0), vec2(12.9898, 78.233))) * 43758.5453 + time * 0.3));
  col += sunColor * sparkle * 0.25 * fres;
  float dist = length(eye - vPos);
  float fog = 1.0 - exp(-pow(fogDensity * dist, 2.0));
  col = mix(col, fogColor, clamp(fog, 0.0, 1.0));
  gl_FragColor = vec4(col, 0.8 + fres * 0.18);
}`;

/** Sky dome, animated water, rolling background hills with trees, and drifting clouds. */
export class Environment {
  private readonly water: ShaderMaterial;
  private readonly waterMesh: Mesh;
  private readonly clouds: Mesh[] = [];
  private readonly meshes: Mesh[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly theme: Theme,
    worldWidth: number,
    waterLevel: number,
  ) {
    const sunDir = new Vector3(...theme.sunDirection).normalize();

    const sky = MeshBuilder.CreateSphere('sky', { diameter: 1600, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
    const skyMat = new ShaderMaterial(
      'skyMat',
      scene,
      { vertexSource: SKY_VERTEX, fragmentSource: SKY_FRAGMENT },
      {
        attributes: ['position'],
        uniforms: ['worldViewProjection', 'top', 'horizon', 'sunDir', 'sunColor', 'stars'],
      },
    );
    skyMat.setColor3('top', theme.skyTop);
    skyMat.setColor3('horizon', theme.skyHorizon);
    skyMat.setVector3('sunDir', sunDir);
    skyMat.setColor3('sunColor', theme.sunColor);
    skyMat.setFloat('stars', theme.stars ? 1 : 0);
    skyMat.backFaceCulling = false;
    skyMat.disableDepthWrite = true;
    sky.material = skyMat;
    sky.infiniteDistance = true;
    sky.isPickable = false;
    this.meshes.push(sky);

    const water = MeshBuilder.CreateGround('water', { width: 900, height: 420, subdivisions: 160 }, scene);
    water.position.set(worldWidth / 2, waterLevel, 170);
    this.waterMesh = water;
    this.water = new ShaderMaterial(
      'waterMat',
      scene,
      { vertexSource: WATER_VERTEX, fragmentSource: WATER_FRAGMENT },
      {
        attributes: ['position'],
        uniforms: ['world', 'viewProjection', 'time', 'eye', 'shallow', 'deep', 'sunDir', 'sunColor', 'fogColor', 'fogDensity'],
        needAlphaBlending: true,
      },
    );
    this.water.setColor3('shallow', theme.waterShallow);
    this.water.setColor3('deep', theme.waterDeep);
    this.water.setVector3('sunDir', sunDir);
    this.water.setColor3('sunColor', theme.sunColor);
    this.water.setColor3('fogColor', theme.fog);
    this.water.setFloat('fogDensity', theme.fogDensity);
    this.water.backFaceCulling = false;
    water.material = this.water;
    water.isPickable = false;
    water.alphaIndex = 10;
    this.meshes.push(water);

    this.buildHills(worldWidth, waterLevel);
    this.buildClouds(worldWidth);
  }

  update(time: number, eye: Vector3, dt: number, waterLevel: number): void {
    this.waterMesh.position.y = waterLevel;
    this.trimGroves(waterLevel);
    this.water.setFloat('time', time);
    this.water.setVector3('eye', eye);
    for (const cloud of this.clouds) {
      cloud.position.x += dt * (0.6 + (cloud.position.z - 150) * 0.004);
      if (cloud.position.x > 420) cloud.position.x = -300;
    }
  }

  dispose(): void {
    for (const m of [...this.meshes, ...this.clouds]) m.dispose(false, true);
  }

  /** Scattered trees per hill band, so the rising sea can take them back. */
  private readonly groves: { mesh: Mesh; bases: number[]; matrices: Matrix[]; sunk: boolean[] }[] = [];
  /** Sea level the groves were last trimmed to; they only change when it moves. */
  private groveWaterLevel = Number.NaN;

  /**
   * Sink the background trees as Sudden Death raises the sea.
   *
   * The hills are built once, with the water where the match started, so without this the flood
   * simply climbs past them and leaves trees standing in open water — which is exactly what it
   * looks like. A swallowed tree is scaled away rather than moved, so nothing has to be rebuilt.
   */
  private trimGroves(waterLevel: number): void {
    if (waterLevel === this.groveWaterLevel) return;
    this.groveWaterLevel = waterLevel;
    const gone = Matrix.Scaling(0, 0, 0);
    for (const grove of this.groves) {
      const drowned = drownedBy(grove.bases, waterLevel);
      let moved = false;
      for (let n = 0; n < drowned.length; n++) {
        if (drowned[n] === grove.sunk[n]) continue;
        grove.sunk[n] = drowned[n];
        grove.mesh.thinInstanceSetMatrixAt(n, drowned[n] ? gone : grove.matrices[n], false);
        moved = true;
      }
      if (moved) grove.mesh.thinInstanceBufferUpdated('matrix');
    }
  }

  private buildHills(worldWidth: number, waterLevel: number): void {
    const rng = mulberry32(99);
    const noise = createNoise2D(rng);
    const layers = [
      { z: 48, depth: 34, height: 11, step: 2.5 },
      { z: 100, depth: 60, height: 22, step: 4 },
      { z: 190, depth: 90, height: 40, step: 6 },
    ];
    const tree = this.createTreeTemplate();
    layers.forEach((layer, index) => {
      const xs: number[] = [];
      for (let x = worldWidth / 2 - 420; x <= worldWidth / 2 + 420; x += layer.step) xs.push(x);
      const zs = [0, 0.15, 0.35, 0.5, 0.65, 0.85, 1];
      const height = (x: number, t: number) => {
        const ridge = Math.sin(t * Math.PI) ** 0.8;
        const h = (noise((x * 0.012) / (index + 1), index * 10) * 0.5 + 0.5) * layer.height + noise(x * 0.05, index * 20 + t) * layer.height * 0.12;
        return waterLevel - 2 + ridge * (h + layer.height * 0.25);
      };
      const positions: number[] = [];
      const indices: number[] = [];
      for (const t of zs) for (const x of xs) positions.push(x, height(x, t), layer.z + t * layer.depth);
      const w = xs.length;
      for (let r = 0; r < zs.length - 1; r++) {
        for (let c = 0; c < w - 1; c++) {
          const a = r * w + c;
          indices.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
        }
      }
      const normals: number[] = [];
      VertexData.ComputeNormals(positions, indices, normals);
      const data = new VertexData();
      Object.assign(data, { positions, indices, normals });
      const mesh = new Mesh(`hills-${index}`, this.scene);
      data.applyToMesh(mesh);
      const mat = new StandardMaterial(`hillsMat-${index}`, this.scene);
      mat.diffuseColor = this.theme.hills[index];
      mat.emissiveColor = this.theme.hills[index].scale(0.18);
      mat.specularColor = Color3.Black();
      mat.backFaceCulling = false;
      mesh.material = mat;
      mesh.isPickable = false;
      this.meshes.push(mesh);

      // Scatter trees along the ridge of the two nearer layers.
      if (index < 2) {
        const count = index === 0 ? 170 : 220;
        const inst = tree.clone(`trees-${index}`);
        inst.isVisible = true;
        // The hill is drawn as rows of triangles between the sampled points, so this — not the
        // smooth function behind it — is the ground a tree stands on and the ground to measure
        // against the waterline.
        const surface = (at: number, t: number) => gridSurface(xs, zs, height, at, t);
        const buffer: number[] = [];
        const one = new Float32Array(16);
        const bases: number[] = [];
        const matrices: Matrix[] = [];
        for (let n = 0; n < count; n++) {
          const x = xs[0] + rng() * (xs[w - 1] - xs[0]);
          const s = (0.8 + rng() * 1.1) * (index === 0 ? 1.1 : 1.9);
          const stretch = s * (0.8 + rng() * 0.5);
          const spin = rng() * 6.28;
          // A band fades to just under the waterline at its front and back edge, so a spot is only
          // usable where there is dry ground to stand on — otherwise a tree ends up in the sea.
          const t = dryScatter((at) => surface(x, at), waterLevel, TREE_CLEARANCE, [0.2 + rng() * 0.45, 0.35 + rng() * 0.3, 0.5]);
          if (t === null) continue;
          const base = surface(x, t) - TREE_SINK;
          const matrix = Matrix.Compose(
            new Vector3(s, stretch, s),
            Quaternion.RotationAxis(Vector3.Up(), spin),
            new Vector3(x, base, layer.z + t * layer.depth),
          );
          matrix.copyToArray(one, 0);
          buffer.push(...one);
          bases.push(base);
          matrices.push(matrix);
        }
        // Not a static buffer: the sea rises during Sudden Death and takes these back.
        inst.thinInstanceSetBuffer('matrix', new Float32Array(buffer), 16, false);
        this.groves.push({ mesh: inst, bases, matrices, sunk: bases.map(() => false) });
        this.meshes.push(inst);
      }
    });
    tree.dispose();
  }

  private createTreeTemplate(): Mesh {
    const parts: Mesh[] = [];
    const paint = (m: Mesh, c: Color3) => {
      const count = m.getTotalVertices();
      const colors = new Float32Array(count * 4);
      for (let k = 0; k < count; k++) colors.set([c.r, c.g, c.b, 1], k * 4);
      m.setVerticesData(VertexBuffer.ColorKind, colors);
      parts.push(m);
    };
    const accent = this.theme.accent ?? Color3.White();
    if (this.theme.style === 'candy') {
      // Lollipop: white stick, a round sweet with concentric swirl rings.
      const stick = MeshBuilder.CreateCylinder('stick', { height: 3.2, diameter: 0.18, tessellation: 6 }, this.scene);
      stick.position.y = 1.6;
      paint(stick, this.theme.trunk);
      const sweet = MeshBuilder.CreateCylinder('sweet', { height: 0.35, diameter: 2.2, tessellation: 18 }, this.scene);
      sweet.rotation.x = Math.PI / 2;
      sweet.position.y = 3.6;
      paint(sweet, this.theme.foliage);
      [0.75, 1.45].forEach((d, k) => {
        const ring = MeshBuilder.CreateTorus('swirl', { diameter: d, thickness: 0.16, tessellation: 18 }, this.scene);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0, 3.6, -0.18);
        paint(ring, k ? accent : this.theme.grass);
      });
    } else {
      const trunk = MeshBuilder.CreateCylinder('trunk', { height: 1.2, diameter: 0.35, tessellation: 6 }, this.scene);
      trunk.position.y = 0.6;
      paint(trunk, this.theme.trunk);
      [0, 1, 2].forEach((k) => {
        const cone = MeshBuilder.CreateCylinder(
          'cone',
          { height: 1.9 - k * 0.35, diameterTop: 0, diameterBottom: 2.2 - k * 0.55, tessellation: 7 },
          this.scene,
        );
        cone.position.y = 1.5 + k * 0.85;
        paint(cone, this.theme.foliage.scale(1 + k * 0.12));
        if (this.theme.style === 'snow') {
          // Snow resting on each tier.
          const cap = MeshBuilder.CreateCylinder('snowCap', { height: 0.5, diameterTop: 0, diameterBottom: 1.2 - k * 0.3, tessellation: 7 }, this.scene);
          cap.position.y = 1.5 + k * 0.85 + (1.9 - k * 0.35) / 2 - 0.2;
          paint(cap, accent);
        }
      });
    }
    const merged = defined(Mesh.MergeMeshes(parts, true), 'tree mesh');
    const mat = new StandardMaterial('treeMat', this.scene);
    mat.specularColor = Color3.Black();
    mat.emissiveColor = this.theme.foliage.scale(0.08);
    merged.material = mat;
    merged.isVisible = false;
    merged.isPickable = false;
    return merged;
  }

  private buildClouds(worldWidth: number): void {
    const rng = mulberry32(5);
    const mat = new StandardMaterial('cloudMat', this.scene);
    mat.diffuseColor = this.theme.clouds;
    mat.emissiveColor = this.theme.clouds.scale(0.55);
    mat.specularColor = Color3.Black();
    mat.alpha = 0.92;
    for (let c = 0; c < 14; c++) {
      const puffs: Mesh[] = [];
      const count = 4 + Math.floor(rng() * 4);
      for (let p = 0; p < count; p++) {
        const puff = MeshBuilder.CreateIcoSphere('puff', { radius: 3 + rng() * 3, subdivisions: 2 }, this.scene);
        puff.position.set((p - count / 2) * 3.4 + rng() * 2, rng() * 2, rng() * 3);
        puff.scaling.y = 0.65;
        puffs.push(puff);
      }
      const cloud = defined(Mesh.MergeMeshes(puffs, true), 'cloud mesh');
      cloud.material = mat;
      cloud.position.set(worldWidth / 2 - 300 + rng() * 700, 42 + rng() * 38, 130 + rng() * 140);
      cloud.isPickable = false;
      this.clouds.push(cloud);
    }
  }
}
