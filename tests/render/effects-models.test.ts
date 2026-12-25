// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { describe, expect, it, vi } from 'vitest';
import type { CrateKind } from '../../src/core/crates';
import { createBody } from '../../src/core/physics';
import type { WeaponId } from '../../src/core/weapons';
import { RecordingContext } from '../support/canvas2d';
import { effectsStage, moment } from '../support/effectsStage';
import { extents, paint, partsList, rgb } from '../support/looks';

const stage = effectsStage();
const material = (name: string) => stage.scene.getMaterialByName(name) as StandardMaterial;
const clickable = () => stage.scene.meshes.filter((m) => m.isPickable).map((m) => m.name);

describe('paints', () => {
  it('are plain colours, some of which shine a little by themselves', () => {
    const paints: [string, string, number][] = [
      ['fxOlive', '#58703a', 0],
      ['fxRed', '#e0322f', 0.3],
      ['fxBomb', '#2f4a2a', 0],
      ['fxCluster', '#d42a24', 0.15],
      ['fxGold', '#f2c230', 0.45],
      ['fxConcrete', '#9c9a94', 0],
      ['fxBanana', '#ffd83a', 0.25],
      ['fxBananaTip', '#5a4020', 0],
      ['fxMetal', '#9aa3ad', 0],
      ['fxWool', '#f4f1ea', 0.25],
      ['fxCrateWood', '#b07a45', 0.08],
      ['fxCrateBand', '#5a3b22', 0],
      ['fxMedWhite', '#f5f5f2', 0.2],
      ['fxStone', '#a9adb3', 0.05],
      ['fxMedRed', '#e12b2b', 0.4],
      ['fxSheepFace', '#2b2522', 0],
      ['fxReticle', '#ff3b3b', 1],
      ['fxClownBox', '#c8308f', 0.12],
      ['fxClownStripe', '#ffd23f', 0.14],
      ['fxPorcelain', '#f4f2ec', 0.05],
      ['fxCobalt', '#1f4fa8', 0.06],
      ['fxBeacon', '#3fa9ff', 1],
      ['fxBeaconBad', '#ff3b3b', 1],
      ['fxTracer', '#ffe27a', 1],
      ['fxMineShell', '#4c5157', 0.05],
      ['fxMineLight', '#ff2d2d', 1],
      ['fxRope', '#d8c08a', 0.1],
    ];
    for (const [name, hex, own] of paints) {
      expect(paint(material(name)), name).toEqual({
        diffuse: hex,
        emissive: rgb(Color3.FromHexString(hex).scale(own)),
        specular: [0.4, 0.4, 0.4],
        alpha: 1,
      });
      expect(material(name).disableLighting, name).toBe(false);
    }
  });

  it('of flames burn without any light on them and from both sides', () => {
    const flames: [string, string, number, number][] = [
      ['fxFlameOuter', '#f04b0b', 1, 0.8],
      ['fxFlameInner', '#ffdc45', 1.2, 0.9],
      ['fxGroundOuter', '#e84b0d', 0.7, 0.5],
      ['fxGroundInner', '#ffb72d', 1, 0.65],
    ];
    for (const [name, hex, own, alpha] of flames) {
      const flame = material(name);
      expect(paint(flame), name).toMatchObject({ diffuse: hex, emissive: rgb(Color3.FromHexString(hex).scale(own)), alpha });
      expect([flame.disableLighting, flame.backFaceCulling], name).toEqual([true, false]);
    }
  });
});

describe('aiming aids', () => {
  it('are built once, hidden, and let every click through', () => {
    const dots = Array.from({ length: 14 }, (_, k) => {
      const d = Math.round((0.14 + k * 0.022) * 1000) / 1000;
      return `charge-${k} | ${d} ${d} ${d} | 0 0 0 | 0 0 0 | chargeMat-${k}`;
    });
    expect(partsList(stage.scene.meshes)).toEqual([
      'strikeCursor | 1.29 0.09 1.29 | 0 0 0 | 1.571 0 0 | fxReticle',
      'strikeBeam | 0.05 30 0.043 | 0 0 -15 | -1.571 0 0 | fxReticle',
      'teleportBar | 1.5 0.12 0.12 | 0 0 0 | 0 0 0 | no material',
      'teleportBar | 0.12 1.5 0.12 | 0 0 0 | 0 0 0 | no material',
      'teleportHalo | 1.1 0.05 1.1 | 0 0 0 | 1.571 0 0 | no material',
      'reticle | 0.62 0.07 0.62 | 0 0 0 | 1.571 0 0 | fxReticle',
      ...dots,
    ]);
    expect(stage.node('teleportCursor').isEnabled()).toBe(false);
    expect(stage.mesh('strikeCursor').isEnabled()).toBe(false);
    expect(stage.scene.meshes.filter((m) => m.name.startsWith('charge-') && m.isEnabled()).length).toBe(0);
  });

  it('glow, each of them, but not the beam', () => {
    const dots = Array.from({ length: 14 }, (_, k) => `charge-${k}`);
    expect(stage.glowing).toEqual(['teleportBar', 'teleportBar', 'teleportHalo', 'reticle', 'strikeCursor', ...dots]);
  });

  it('the charge runs from yellow to red', () => {
    const colour = (k: number) => rgb(material(`chargeMat-${k}`).emissiveColor);
    expect(colour(0)).toEqual([1, 0.9, 0.2]);
    expect(colour(13)).toEqual([1, 0.15, 0.1]);
    // Four thirteenths of the way.
    expect(colour(4)).toEqual([1, 0.669, 0.169]);
  });
});

describe('projectile models', () => {
  const build = (weapon: WeaponId) => {
    stage.glowing.length = 0;
    const p = { id: 1, weapon, x: 0, y: 0, vx: 0, vy: 0, age: 0 };
    return stage.added(() => {
      stage.effects.syncProjectiles(moment({ projectiles: [p] }), 0);
    });
  };
  const cap = 'grenadeCap | 0.12 0.12 0.12 | 0 0.2 0 | 0 0 0 | fxMetal';
  const ball = (paintName: string) => `grenadeBall | 0.36 0.36 0.36 | 0 0 0 | 0 0 0 | ${paintName}`;
  const missile = ['missileBody | 0.17 0.62 0.17 | 0 0 0 | 0 0 1.571 | fxOlive', 'missileNose | 0.17 0.22 0.17 | 0.42 0 0 | 0 0 -1.571 | fxRed'];
  const banana = [
    'bananaBody | 0.55 0.244 0.21 | 0 0 0 | 0 0 0 | fxBanana',
    'bananaTip | 0.07 0.07 0.07 | -0.251 0.021 0 | 0 0 0 | fxBananaTip',
    'bananaTip | 0.07 0.07 0.07 | 0.251 0.021 0 | 0 0 0 | fxBananaTip',
  ];

  it.each<[WeaponId, number, string[], string[]]>([
    ['bazooka', 1, missile, ['missileNose']],
    ['airbomb', 1, missile, ['missileNose']],
    ['cluster', 1, [ball('fxCluster'), cap], []],
    ['grenade', 1, [ball('fxBomb'), cap], []],
    [
      'holy',
      1.35,
      [ball('fxGold'), cap, 'holyCross | 0.05 0.26 0.05 | 0 0.38 0 | 0 0 0 | fxGold', 'holyCross | 0.16 0.05 0.05 | 0 0.42 0 | 0 0 0 | fxGold'],
      ['holyCross', 'holyCross'],
    ],
    ['banana', 1.4, banana, []],
    ['bananalet', 0.9, banana, []],
    ['bomblet', 1, ['bombletBall | 0.2 0.2 0.2 | 0 0 0 | 0 0 0 | fxCluster'], ['bombletBall']],
    [
      'mulebody',
      1.2,
      [
        'muleBlock | 2.4 1.1 1 | 0 0.4 0 | 0 0 0 | fxConcrete',
        'muleBlock | 0.55 1.1 0.6 | 1.25 1.15 0 | 0 0 -0.5 | fxConcrete',
        'muleBlock | 0.9 0.55 0.55 | 1.65 1.65 0 | 0 0 0 | fxConcrete',
        'muleBlock | 0.14 0.5 0.12 | 1.45 2.15 -0.14 | 0 0 0 | fxConcrete',
        'muleBlock | 0.14 0.5 0.12 | 1.45 2.15 0.14 | 0 0 0 | fxConcrete',
        'muleBlock | 0.28 1 0.28 | -0.85 -0.55 -0.3 | 0 0 0 | fxConcrete',
        'muleBlock | 0.28 1 0.28 | -0.85 -0.55 0.3 | 0 0 0 | fxConcrete',
        'muleBlock | 0.28 1 0.28 | 0.85 -0.55 -0.3 | 0 0 0 | fxConcrete',
        'muleBlock | 0.28 1 0.28 | 0.85 -0.55 0.3 | 0 0 0 | fxConcrete',
        'muleBlock | 0.14 0.7 0.14 | -1.3 0.4 0 | 0 0 0.6 | fxConcrete',
      ],
      [],
    ],
    [
      'ming',
      1,
      [
        'vaseBody | 0.44 0.5 0.44 | 0 0 0 | 0 0 0 | fxPorcelain',
        'vaseFoot | 0.26 0.1 0.253 | 0 -0.26 0 | 0 0 0 | fxPorcelain',
        'vaseNeck | 0.2 0.2 0.195 | 0 0.32 0 | 0 0 0 | fxPorcelain',
        'vaseLip | 0.263 0.049 0.27 | 0 0.42 0 | 0 0 0 | fxPorcelain',
        'vaseBand | 0.52 0.07 0.52 | 0 0.02 0 | 0 0 0 | fxCobalt',
        'vaseBandLow | 0.4 0.04 0.4 | 0 -0.16 0 | 0 0 0 | fxCobalt',
      ],
      [],
    ],
    ['shard', 1, ['porcelainShard | 0.62 0.48 0.16 | 0 0 0 | 0 0 0 | fxPorcelain', 'cobaltShardMark | 0.46 0.15 0 | 0 0 0 | 0 0 0 | fxCobalt'], []],
    [
      'fuelgob',
      1,
      ['fuelOuter | 0.34 0.34 0.34 | 0 0 0 | 0 0 0 | fxFlameOuter', 'fuelCore | 0.18 0.18 0.18 | 0 0 0 | 0 0 0 | fxFlameInner'],
      ['fuelOuter', 'fuelCore'],
    ],
  ])('%s, drawn at %d', (weapon, scale, parts, glowing) => {
    const meshes = build(weapon);
    expect(partsList(meshes.map((m) => Object.assign(m, { isPickable: false })))).toEqual(parts);
    expect((meshes[0].parent as unknown as { scaling: { asArray(): number[] } }).scaling.asArray()).toEqual([scale, scale, scale]);
    expect(stage.glowing).toEqual(glowing);
  });

  it.each<WeaponId>(['mulebody', 'ming', 'shard', 'fuelgob'])('%s never catches a click', (weapon) => {
    build(weapon);
    expect(clickable()).toEqual([]);
  });

  it('only a rocket leaves a trail', () => {
    build('airbomb');
    expect(stage.scene.particleSystems.map((p) => p.name)).toEqual([]);
  });

  it('the banana bends down in the middle and is thickest there', () => {
    const [body] = build('banana');
    // The arc runs from 0.021 at the ends to -0.1; the skin is 0.035 thick there and 0.105 here, on a ten-sided tube.
    expect(extents(body)).toMatchObject({ min: [-0.275, -0.2, -0.105], max: [0.275, 0.044, 0.105] });
  });

  it('a shard is a closed splinter whose marking lies on the face towards the camera', () => {
    const [shard, marking] = build('shard');
    const corners = (z: number) => [-0.32, -0.17, z, 0.3, -0.1, z, 0.17, 0.31, z, -0.22, 0.22, z];
    const data = (mesh: typeof shard, kind: string) => Array.from(mesh.getVerticesData(kind)!, (v) => Math.round(v * 1000) / 1000);
    expect(data(shard, VertexBuffer.PositionKind)).toEqual([...corners(-0.08), ...corners(0.08)]);
    const indices = Array.from(shard.getIndices()!);
    expect(indices).toHaveLength(36);
    // Closed: every edge is walked once in each direction.
    const edges = new Set<string>();
    for (let k = 0; k < 36; k += 3) for (let e = 0; e < 3; e++) edges.add(`${indices[k + e]}>${indices[k + ((e + 1) % 3)]}`);
    expect(edges.size).toBe(36);
    for (const edge of edges) expect(edges).toContain(edge.split('>').reverse().join('>'));
    const normals = data(shard, VertexBuffer.NormalKind);
    expect(normals).toHaveLength(24);
    for (let v = 0; v < 8; v++) expect(Math.hypot(...normals.slice(v * 3, v * 3 + 3))).toBeCloseTo(1, 2);

    expect(data(marking, VertexBuffer.PositionKind)).toEqual([-0.22, -0.05, -0.085, 0.22, 0, -0.085, 0.19, 0.1, -0.085, -0.24, 0.05, -0.085]);
    expect(Array.from(marking.getIndices()!)).toEqual([0, 2, 1, 0, 3, 2]);
    expect(data(marking, VertexBuffer.NormalKind)).toEqual([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1]);
  });
});

describe('models on the ground and in the sky', () => {
  it.each<[CrateKind, string[], string[]]>([
    [
      'health',
      [
        'crateBox | 0.82 0.82 0.82 | 0 0 0 | 0 0 0 | fxMedWhite',
        'crossH | 0.56 0.16 0.02 | 0 0 -0.42 | 0 0 0 | fxMedRed',
        'crossV | 0.16 0.56 0.02 | 0 0 -0.42 | 0 0 0 | fxMedRed',
      ],
      [],
    ],
    [
      'mystery',
      [
        'crateBox | 0.82 0.82 0.82 | 0 0 0 | 0 0 0 | fxClownBox',
        'stripe | 0.16 0.84 0.84 | -0.24 0 0 | 0 0 0 | fxClownStripe',
        'stripe | 0.16 0.84 0.84 | 0.24 0 0 | 0 0 0 | fxClownStripe',
        'lid | 0.88 0.12 0.88 | 0 0.41 0 | 0 0 0 | fxClownStripe',
        'knob | 0.18 0.18 0.18 | 0 0.53 0 | 0 0 0 | fxMedWhite',
        'markTop | 0.3 0.1 0.02 | 0.02 0.2 -0.43 | 0 0 0.1 | fxMedWhite',
        'markSide | 0.1 0.2 0.02 | 0.14 0.08 -0.43 | 0 0 0 | fxMedWhite',
        'markStem | 0.1 0.18 0.02 | 0.02 -0.04 -0.43 | 0 0 0 | fxMedWhite',
        'markDot | 0.1 0.1 0.02 | 0.02 -0.22 -0.43 | 0 0 0 | fxMedWhite',
      ],
      ['knob'],
    ],
    [
      'weapon',
      [
        'crateBox | 0.82 0.82 0.82 | 0 0 0 | 0 0 0 | fxCrateWood',
        'band | 0.85 0.1 0.85 | 0 -0.28 0 | 0 0 0 | fxCrateBand',
        'band | 0.85 0.1 0.85 | 0 0.28 0 | 0 0 0 | fxCrateBand',
        'mark | 0.1 0.46 0.02 | 0 0 -0.43 | 0 0 0.785 | fxCrateBand',
      ],
      [],
    ],
  ])('a %s crate', (kind, parts, glowing) => {
    stage.glowing.length = 0;
    const crate = { id: 1, kind, body: createBody(0, 0, 0.45) };
    const meshes = stage.added(() => {
      stage.effects.syncCrates(moment({ crates: [crate] }), 0.1);
    });
    expect(partsList(meshes)).toEqual(parts);
    expect(stage.glowing).toEqual(glowing);
  });

  it('a mine is a disc with a rim and a lamp on top', () => {
    const mine = { id: 1, state: 'armed', body: createBody(0, 0, 0.3) };
    const meshes = stage.added(() => {
      stage.effects.syncMines(moment({ mines: [mine] }), 0);
    });
    expect(partsList(meshes)).toEqual([
      'mineShell | 0.56 0.22 0.56 | 0 0 0 | 0 0 0 | fxMineShell',
      'mineRim | 0.62 0.069 0.63 | 0 0.02 0 | 0 0 0 | fxMetal',
      'mineLight | 0.16 0.16 0.16 | 0 0.17 0 | 0 0 0 | fxMineLight',
    ]);
  });

  it('the bomber', () => {
    stage.glowing.length = 0;
    const meshes = stage.added(() => {
      stage.effects.plane(5, 50, -1, 20);
    });
    expect(partsList(meshes)).toEqual([
      'fuselage | 0.6 3.2 0.585 | 0 0 0 | 0 0 1.571 | fxOlive',
      'wing | 0.9 0.08 4.2 | 0.2 0 0 | 0 0 0 | fxOlive',
      'tailWing | 0.45 0.06 1.5 | -1.45 0.05 0 | 0 0 0 | fxOlive',
      'fin | 0.5 0.7 0.06 | -1.45 0.35 0 | 0 0 0 | fxRed',
      'cockpit | 0.7 0.4 0.35 | 0.55 0.3 0 | 0 0 0 | fxMetal',
      'nose | 0.4 0.4 0.4 | 1.6 0 0 | 0 0 0 | fxRed',
      'propeller | 0.05 1.3 0.12 | 1.8 0 0 | 0 0 0 | fxMetal',
    ]);
    expect(stage.glowing).toEqual(['nose']);
    expect(stage.node('plane').scaling.asArray()).toEqual([-1.6, 1.6, 1.6]);
    expect(stage.node('plane').position.asArray()).toEqual([5, 50, -1.5]);
  });

  describe('a tombstone', () => {
    const grave = (name: string) => ({ id: 1, team: 0, name, body: { ...createBody(0, 0, 0.45), grounded: true } });
    const stand = (...graves: object[]) => {
      stage.effects.syncGraves(moment({ graves, teams: [{ config: { color: '#3366cc' } }] }), 1);
    };

    it('is a rounded slab on a base, with a ribbon in the team colour and a sprout', () => {
      const meshes = stage.added(() => {
        stand(grave('Ruby'));
      });
      expect(partsList(meshes)).toEqual([
        'graveSlab | 0.9 0.8 0.28 | 0 0.4 0 | 0 0 0 | fxStone',
        'graveTop | 0.9 0.28 0.9 | 0 0.8 0 | 1.571 0 0 | fxStone',
        'graveBase | 1.1 0.14 0.42 | 0 0.07 0 | 0 0 0 | fxStone',
        'graveFace | 0.82 0.82 0 | 0 0.55 -0.15 | 0 0 0 | graveTextMat',
        'graveRibbon | 0.92 0.1 0.3 | 0 0.18 0 | 0 0 0 | graveRibbon',
        'graveSprout | 0.08 0.3 0.069 | 0.25 1.05 0 | 0 0 -0.4 | fxOlive',
      ]);
      expect(paint(material('graveRibbon'))).toMatchObject({ diffuse: '#3366cc', emissive: [0.05, 0.1, 0.2] });
    });

    it('has its lettering centred on a see-through face', () => {
      const lines: unknown[] = [];
      vi.spyOn(RecordingContext.prototype, 'fillText').mockImplementation(function (this: RecordingContext, text, x, y) {
        lines.push([text, x, y, this.font, this.textAlign, this.fillStyle]);
      });
      const cleared = vi.spyOn(RecordingContext.prototype, 'clearRect');
      const uploaded = vi.spyOn(DynamicTexture.prototype, 'update');
      stand(grave('Ten chars.'));
      expect(lines).toEqual([
        ['R.I.P.', 128, 118, 'bold 76px sans-serif', 'center', '#4a4e55'],
        ['Ten chars.', 128, 190, 'bold 40px sans-serif', 'center', '#4a4e55'],
      ]);
      expect(cleared).toHaveBeenCalledExactlyOnceWith(0, 0, 256, 256);
      expect(uploaded).toHaveBeenCalledTimes(1);
      const face = material('graveTextMat');
      const texture = face.diffuseTexture!;
      expect(texture.getSize()).toEqual({ width: 256, height: 256 });
      expect([texture.hasAlpha, face.useAlphaFromDiffuseTexture, texture.noMipmap]).toEqual([true, true, false]);
    });

    it('takes its meshes, its lettering and its ribbon away with it', () => {
      const meshes = stage.scene.meshes.length;
      stand(grave('Ruby'));
      stand();
      expect(stage.scene.meshes.length).toBe(meshes);
      expect(['graveTextMat', 'graveRibbon'].filter((name) => stage.scene.getMaterialByName(name))).toEqual([]);
      expect(stage.scene.textures.map((t) => t.name)).toEqual(['softDot']);
    });
  });
});
