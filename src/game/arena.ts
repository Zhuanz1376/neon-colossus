import * as THREE from 'three';
import { GAME_CONFIG, PLAYER_COLORS } from './config';
import { getScene, type SceneProfile } from './loadout';
import { loadGLB } from './models';
import type { SceneId } from './types';

const seededRandom = (seed: number): (() => number) => {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
};

export class Arena {
  readonly group = new THREE.Group();
  private readonly backgroundGroup = new THREE.Group();
  private readonly decorGroup = new THREE.Group();
  private readonly rotatingRings: THREE.Object3D[] = [];
  private readonly decorSpinners: THREE.Object3D[] = [];
  private readonly floatingNodes: { node: THREE.Object3D; baseY: number; phase: number }[] = [];
  private ambientMaterial: THREE.PointsMaterial | null = null;
  private readonly energyMaterial: THREE.MeshBasicMaterial;
  private readonly lightMaterial: THREE.MeshStandardMaterial;
  private readonly padMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly scene: THREE.Scene;
  private profile: SceneProfile;
  private disposed = false;
  private buildToken = 0;
  private blenderScene = false;
  private spinRing: THREE.Object3D | null = null;
  private underRingNode: THREE.Object3D | null = null;
  private wallMaterial: THREE.Material | null = null;
  private pulseGlow: { material: THREE.MeshStandardMaterial; base: number }[] = [];
  private readonly compact: boolean;

  constructor(scene: THREE.Scene, sceneId: SceneId = 'ufo', compact = false) {
    this.scene = scene;
    this.compact = compact;
    this.profile = getScene(sceneId);
    this.energyMaterial = new THREE.MeshBasicMaterial({
      color: this.profile.accent,
      transparent: true,
      opacity: 0.055,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lightMaterial = new THREE.MeshStandardMaterial({
      color: this.profile.accent,
      emissive: this.profile.accent,
      emissiveIntensity: 2.2,
      metalness: 0.3,
      roughness: 0.25,
    });
    scene.add(this.group, this.backgroundGroup, this.decorGroup);
    this.rebuild(this.profile.id);
  }

  get currentProfile(): SceneProfile {
    return this.profile;
  }

  setScene(sceneId: SceneId): void {
    if (sceneId === this.profile.id) return;
    this.rebuild(sceneId);
  }

  dispose(): void {
    this.disposed = true;
  }

  private rebuild(sceneId: SceneId): void {
    this.buildToken += 1;
    this.blenderScene = false;
    this.spinRing = null;
    this.underRingNode = null;
    this.wallMaterial = null;
    this.pulseGlow = [];
    this.profile = getScene(sceneId);
    this.energyMaterial.color.set(this.profile.accent);
    this.lightMaterial.color.set(this.profile.accent);
    this.lightMaterial.emissive.set(this.profile.accent);
    this.rotatingRings.length = 0;
    this.padMaterials.length = 0;
    this.disposeGroup(this.group);
    this.disposeGroup(this.backgroundGroup);
    this.disposeGroup(this.decorGroup);
    this.decorSpinners.length = 0;
    this.floatingNodes.length = 0;
    this.ambientMaterial = null;
    this.scene.background = new THREE.Color(this.profile.background);
    this.scene.fog = new THREE.FogExp2(this.profile.fog, sceneId === 'reactor' ? 0.007 : 0.0055);
    this.buildBackground();
    this.buildArena();
    this.buildDecor();
    void this.attachBlenderScene(sceneId, this.buildToken);
  }

  private async attachBlenderScene(sceneId: SceneId, token: number): Promise<void> {
    try {
      const model = await loadGLB(`/models/arena-${sceneId}.glb`);
      if (this.disposed || token !== this.buildToken) return;
      const root = model.getObjectByName('arena') ?? model;
      const spinRing = model.getObjectByName('ringSpin');
      const underRing = model.getObjectByName('underRing');
      const wallNode = model.getObjectByName('energyWall');
      if (!spinRing || !underRing || !wallNode) throw new Error('missing arena nodes');
      this.disposeGroup(this.group);
      this.group.add(model);
      this.blenderScene = true;
      this.spinRing = spinRing;
      this.underRingNode = underRing;
      const wallMaterial = (wallNode as THREE.Mesh).material;
      this.wallMaterial = Array.isArray(wallMaterial) ? wallMaterial[0] : wallMaterial;
      this.pulseGlow = [];
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of objectMaterials) {
          if (material instanceof THREE.MeshStandardMaterial && material.name.startsWith('glow_') && material !== this.wallMaterial) {
            this.pulseGlow.push({ material, base: material.emissiveIntensity });
          }
        }
      });
      void root;
    } catch {
      // keep the procedural arena
    }
  }

  private disposeGroup(group: THREE.Group): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    group.traverse((object) => {
      const renderable = object as THREE.Mesh | THREE.Line | THREE.Points;
      if (renderable.geometry) geometries.add(renderable.geometry);
      if (!renderable.material) return;
      const objectMaterials = Array.isArray(renderable.material) ? renderable.material : [renderable.material];
      for (const material of objectMaterials) {
        if (material !== this.energyMaterial && material !== this.lightMaterial) materials.add(material);
      }
    });
    group.clear();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  }

  private buildArena(): void {
    const profile = this.profile;
    const accent = new THREE.Color(profile.accent);
    const hullColor = new THREE.Color(profile.hull);
    const panelColor = new THREE.Color(profile.floor).multiplyScalar(1.35);
    const panelAlternate = new THREE.Color(profile.floor).multiplyScalar(0.86);
    const hullMaterial = new THREE.MeshStandardMaterial({ color: hullColor, metalness: 0.88, roughness: 0.3 });
    const edgeMaterial = new THREE.MeshStandardMaterial({ color: hullColor.clone().lerp(accent, 0.22), metalness: 0.9, roughness: 0.22 });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: profile.background, metalness: 0.82, roughness: 0.38 });

    const lowerHull = new THREE.Mesh(new THREE.CylinderGeometry(12.4, 8.2, 1.8, 64), hullMaterial);
    lowerHull.position.y = -1.32;
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    this.group.add(lowerHull);

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(12.8, 12.4, 0.5, 64), edgeMaterial);
    deck.position.y = -0.36;
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.group.add(deck);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(12.35, 12.35, 0.12, 64),
      new THREE.MeshStandardMaterial({ color: profile.floor, metalness: profile.id === 'glacier' ? 0.82 : 0.68, roughness: profile.id === 'glacier' ? 0.22 : 0.52 }),
    );
    floor.position.y = -0.04;
    floor.receiveShadow = true;
    this.group.add(floor);

    const energyWall = new THREE.Mesh(new THREE.CylinderGeometry(12.9, 12.9, 1.85, 96, 1, true), this.energyMaterial);
    energyWall.position.y = 0.93;
    this.group.add(energyWall);
    const barrierTop = new THREE.Mesh(new THREE.TorusGeometry(12.9, 0.035, 6, 96), this.energyMaterial);
    barrierTop.rotation.x = Math.PI / 2;
    barrierTop.position.y = 1.86;
    this.group.add(barrierTop);

    for (let index = 0; index < 12; index += 1) {
      const panel = new THREE.Mesh(
        new THREE.RingGeometry(2.2, 12.15, 12, 1, (index / 12) * Math.PI * 2, (Math.PI * 2) / 12 - 0.025),
        new THREE.MeshStandardMaterial({
          color: index % 2 === 0 ? panelColor : panelAlternate,
          metalness: 0.72,
          roughness: profile.id === 'glacier' ? 0.28 : 0.46,
          side: THREE.DoubleSide,
        }),
      );
      panel.rotation.x = -Math.PI / 2;
      panel.position.y = 0.035;
      panel.receiveShadow = true;
      this.group.add(panel);
    }

    const linePoints: number[] = [];
    for (let index = 0; index < 24; index += 1) {
      const angle = (index / 24) * Math.PI * 2;
      linePoints.push(Math.sin(angle) * 2.2, 0.055, Math.cos(angle) * 2.2);
      linePoints.push(Math.sin(angle) * 12.1, 0.055, Math.cos(angle) * 12.1);
    }
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePoints, 3));
    this.group.add(new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.48 })));

    for (const radius of [2.15, 8.4, 12.55]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, radius === 12.55 ? 0.12 : 0.045, 8, 96), edgeMaterial);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = radius === 12.55 ? 0.02 : 0.07;
      this.group.add(ring);
      if (radius === 8.4) this.rotatingRings.push(ring);
    }

    const underRing = new THREE.Mesh(new THREE.TorusGeometry(9.4, 0.18, 8, 96), this.lightMaterial);
    underRing.rotation.x = Math.PI / 2;
    underRing.position.y = -2.18;
    this.group.add(underRing);
    this.rotatingRings.push(underRing);

    const center = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.07, profile.id === 'glacier' ? 12 : 6), darkMaterial);
    center.position.y = 0.08;
    center.receiveShadow = true;
    this.group.add(center);
    const centerRing = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.045, 6, 6), this.lightMaterial);
    centerRing.rotation.x = Math.PI / 2;
    centerRing.position.y = 0.13;
    this.group.add(centerRing);

    for (let index = 0; index < 32; index += 1) {
      const angle = (index / 32) * Math.PI * 2;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.18), index % 4 === 0 ? this.lightMaterial : hullMaterial);
      lamp.position.set(Math.sin(angle) * 12.62, 0.13, Math.cos(angle) * 12.62);
      lamp.rotation.y = angle;
      this.group.add(lamp);
    }

    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2 + Math.PI / 8;
      const pylon = new THREE.Group();
      pylon.position.set(Math.sin(angle) * 12.55, 0, Math.cos(angle) * 12.55);
      pylon.rotation.y = angle;
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), hullMaterial);
      base.position.y = 0.26;
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 0.22), edgeMaterial);
      stem.position.y = 1.05;
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), this.lightMaterial);
      cap.position.y = 1.88;
      pylon.add(base, stem, cap);
      this.group.add(pylon);
    }

    for (let id = 0; id < 2; id += 1) {
      const padMaterial = new THREE.MeshStandardMaterial({
        color: PLAYER_COLORS[id],
        emissive: PLAYER_COLORS[id],
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.72,
        metalness: 0.5,
        roughness: 0.35,
      });
      this.padMaterials.push(padMaterial);
      const pad = new THREE.Group();
      pad.position.set(0, 0.09, id === 0 ? 5.2 : -5.2);
      for (const radius of [1.2, 1.55]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.035, 6, 48), padMaterial);
        ring.rotation.x = Math.PI / 2;
        pad.add(ring);
      }
      const mark = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.38, 6), padMaterial);
      mark.rotation.x = -Math.PI / 2;
      pad.add(mark);
      this.group.add(pad);
    }

    const undersideGlow = new THREE.Mesh(
      new THREE.CircleGeometry(8.1, 64),
      new THREE.MeshBasicMaterial({ color: profile.under, transparent: true, opacity: profile.id === 'reactor' ? 0.22 : 0.1, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    undersideGlow.rotation.x = Math.PI / 2;
    undersideGlow.position.y = -2.25;
    this.group.add(undersideGlow);
  }

  private buildDecor(): void {
    const accent = new THREE.Color(this.profile.accent);
    const random = seededRandom(this.profile.id === 'reactor' ? 81 : this.profile.id === 'glacier' ? 37 : 17);
    const glowMaterial = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 2.4,
      metalness: 0.25,
      roughness: 0.25,
    });
    const beamMaterial = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const particlePositions: number[] = [];
    const ambientCount = this.compact ? 90 : 180;
    for (let index = 0; index < ambientCount; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 4 + random() * 18;
      particlePositions.push(Math.sin(angle) * radius, 0.4 + random() * 8, Math.cos(angle) * radius);
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.Float32BufferAttribute(particlePositions, 3));
    this.ambientMaterial = new THREE.PointsMaterial({
      color: accent,
      size: 0.065,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = new THREE.Points(particleGeometry, this.ambientMaterial);
    particles.name = 'ambientParticles';
    this.decorGroup.add(particles);
    this.decorSpinners.push(particles);

    const scanner = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 12.15, 96, 1, 0, Math.PI * 0.12),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.11, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    scanner.rotation.x = -Math.PI / 2;
    scanner.position.y = 0.12;
    this.decorGroup.add(scanner);
    this.decorSpinners.push(scanner);

    for (let index = 0; index < 12; index += 1) {
      const angle = index / 12 * Math.PI * 2;
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 1.15), glowMaterial);
      marker.position.set(Math.sin(angle) * 10.85, 0.13, Math.cos(angle) * 10.85);
      marker.rotation.y = angle;
      this.decorGroup.add(marker);
    }

    const beaconCount = this.compact ? 4 : 8;
    for (let index = 0; index < beaconCount; index += 1) {
      const angle = index / beaconCount * Math.PI * 2 + Math.PI / 8;
      const radius = 14.2;
      const beacon = new THREE.Group();
      beacon.position.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.22, 8), glowMaterial);
      base.position.y = -0.1;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.09, 4.8, 8, 1, true), beamMaterial);
      beam.position.y = 2.35;
      const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), glowMaterial);
      crown.position.y = 4.8;
      beacon.add(base, beam, crown);
      this.decorGroup.add(beacon);
      this.floatingNodes.push({ node: crown, baseY: 4.8, phase: index * 0.8 });
    }

    const spotlightCount = this.compact ? 2 : 4;
    for (let index = 0; index < spotlightCount; index += 1) {
      const angle = index / spotlightCount * Math.PI * 2 + Math.PI / 4;
      const spotlight = new THREE.SpotLight(accent, 42, 30, 0.34, 0.85, 1.5);
      spotlight.position.set(Math.sin(angle) * 11, 8.5, Math.cos(angle) * 11);
      spotlight.target.position.set(0, 0, 0);
      this.decorGroup.add(spotlight, spotlight.target);
    }

    const orbit = new THREE.Group();
    orbit.position.y = -2.5;
    for (let index = 0; index < 3; index += 1) {
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), glowMaterial);
      const angle = index / 3 * Math.PI * 2;
      node.position.set(Math.sin(angle) * 9.8, 0, Math.cos(angle) * 9.8);
      orbit.add(node);
    }
    this.decorGroup.add(orbit);
    this.decorSpinners.push(orbit);
  }

  private updateDecor(elapsed: number): void {
    for (let index = 0; index < this.decorSpinners.length; index += 1) {
      this.decorSpinners[index].rotation.y = elapsed * (index === 0 ? 0.035 : index === 1 ? 0.22 : -0.08);
    }
    for (const item of this.floatingNodes) {
      item.node.position.y = item.baseY + Math.sin(elapsed * 1.7 + item.phase) * 0.18;
      item.node.rotation.y = elapsed * 0.8 + item.phase;
    }
    if (this.ambientMaterial) this.ambientMaterial.opacity = 0.4 + Math.sin(elapsed * 0.8) * 0.1;
  }

  private addReactorStructures(
    hullMaterial: THREE.Material = new THREE.MeshStandardMaterial({ color: this.profile.hull, metalness: 0.88, roughness: 0.3 }),
    edgeMaterial: THREE.Material = new THREE.MeshStandardMaterial({ color: this.profile.rim, metalness: 0.9, roughness: 0.22 }),
  ): void {
    const random = seededRandom(1212);
    for (let index = 0; index < 10; index += 1) {
      const angle = (index / 10) * Math.PI * 2;
      const tower = new THREE.Group();
      tower.position.set(Math.sin(angle) * 17, -2, Math.cos(angle) * 17);
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 2.6), hullMaterial);
      base.position.y = 0;
      const column = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5 + random() * 4, 1.1), edgeMaterial);
      column.position.y = 2.6;
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.6, 0.08), this.lightMaterial);
      glow.position.set(0, 2.8, 0.6);
      tower.add(base, column, glow);
      this.backgroundGroup.add(tower);
    }
  }

  private addIceStructures(): void {
    const random = seededRandom(303);
    const iceMaterial = new THREE.MeshStandardMaterial({
      color: 0x8cecff,
      emissive: 0x1b6c85,
      emissiveIntensity: 0.35,
      metalness: 0.3,
      roughness: 0.16,
      transparent: true,
      opacity: 0.82,
      flatShading: true,
    });
    const shardCount = this.compact ? 18 : 34;
    for (let index = 0; index < shardCount; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 17 + random() * 24;
      const height = 2 + random() * 9;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.5 + random() * 1.4, height, 5), iceMaterial);
      shard.position.set(Math.sin(angle) * radius, -5 + height * 0.5, Math.cos(angle) * radius);
      shard.rotation.z = (random() - 0.5) * 0.35;
      this.backgroundGroup.add(shard);
    }
  }

  private buildBackground(): void {
    const random = seededRandom(this.profile.id === 'reactor' ? 1212 : this.profile.id === 'glacier' ? 303 : 707);
    const starPositions: number[] = [];
    const starColors: number[] = [];
    const starCount = this.compact ? 450 : this.profile.id === 'reactor' ? 650 : 1500;
    for (let index = 0; index < starCount; index += 1) {
      const radius = 60 + random() * 100;
      const theta = random() * Math.PI * 2;
      const phi = Math.acos(2 * random() - 1);
      starPositions.push(radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
      const brightness = 0.5 + random() * 0.5;
      starColors.push(brightness * 0.72, brightness * 0.88, brightness);
    }
    const starsGeometry = new THREE.BufferGeometry();
    starsGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    starsGeometry.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
    this.backgroundGroup.add(new THREE.Points(starsGeometry, new THREE.PointsMaterial({ size: 0.22, vertexColors: true, sizeAttenuation: true })));

    if (this.profile.id === 'reactor') {
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(8.5, 48, 32),
        new THREE.MeshStandardMaterial({ color: 0x6d160c, emissive: 0xff3b18, emissiveIntensity: 1.5, roughness: 0.72 }),
      );
      core.position.set(-24, 10, -44);
      this.backgroundGroup.add(core);
      for (const radius of [11.5, 14, 17]) {
        const orbit = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.12, 8, 96), this.lightMaterial);
        orbit.position.copy(core.position);
        orbit.rotation.set(1.15, 0.3, -0.25);
        this.backgroundGroup.add(orbit);
      }
      this.addReactorStructures();
    } else {
      const planetColor = this.profile.id === 'glacier' ? 0x356778 : 0x15313e;
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(8.5, 48, 32),
        new THREE.MeshStandardMaterial({ color: planetColor, roughness: 0.92, metalness: 0.05, emissive: this.profile.fog, emissiveIntensity: 0.5 }),
      );
      planet.position.set(-29, 11, -42);
      this.backgroundGroup.add(planet);
      const planetRing = new THREE.Mesh(
        new THREE.RingGeometry(11, 15, 96),
        new THREE.MeshBasicMaterial({ color: this.profile.rim, transparent: true, opacity: 0.24, side: THREE.DoubleSide }),
      );
      planetRing.position.copy(planet.position);
      planetRing.rotation.set(1.15, 0.3, -0.25);
      this.backgroundGroup.add(planetRing);

      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(3.2, 32, 24),
        new THREE.MeshStandardMaterial({ color: this.profile.id === 'glacier' ? 0x53727e : 0x5c3b2d, roughness: 1, emissive: this.profile.fog, emissiveIntensity: 0.4 }),
      );
      moon.position.set(34, 18, -55);
      this.backgroundGroup.add(moon);
      if (this.profile.id === 'glacier') this.addIceStructures();
    }

    const rockMaterial = new THREE.MeshStandardMaterial({ color: this.profile.hull, roughness: 0.95, flatShading: true });
    const rockCount = this.compact ? 12 : 22;
    for (let index = 0; index < rockCount; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 18 + random() * 28;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4 + random() * 1.4, 0), rockMaterial);
      rock.position.set(Math.sin(angle) * radius, -4 - random() * 14, Math.cos(angle) * radius);
      rock.rotation.set(random() * 3, random() * 3, random() * 3);
      this.backgroundGroup.add(rock);
    }
  }

  update(elapsed: number): void {
    this.group.position.y = Math.sin(elapsed * 0.62) * 0.08;
    this.updateDecor(elapsed);
    if (this.blenderScene) {
      if (this.spinRing) this.spinRing.rotation.z = elapsed * 0.1;
      if (this.underRingNode) this.underRingNode.rotation.z = -elapsed * 0.12;
      if (this.wallMaterial && 'opacity' in this.wallMaterial) {
        (this.wallMaterial as THREE.MeshStandardMaterial).opacity = 0.5 + Math.sin(elapsed * 1.7) * 0.12;
      }
      for (const glow of this.pulseGlow) {
        glow.material.emissiveIntensity = glow.base * (0.82 + Math.sin(elapsed * 2.2) * 0.3);
      }
      return;
    }
    for (let index = 0; index < this.rotatingRings.length; index += 1) {
      this.rotatingRings[index].rotation.z = elapsed * (index === 0 ? 0.08 : -0.12);
    }
    this.lightMaterial.emissiveIntensity = 1.8 + Math.sin(elapsed * 2.2) * 0.45;
    this.energyMaterial.opacity = 0.045 + Math.sin(elapsed * 1.7) * 0.012;
    for (let index = 0; index < this.padMaterials.length; index += 1) {
      this.padMaterials[index].emissiveIntensity = 0.5 + Math.sin(elapsed * 2.5 + index * Math.PI) * 0.18;
    }
  }

  get boundaryRadius(): number {
    return GAME_CONFIG.arenaRadius + 1.25;
  }
}
