import * as THREE from 'three';
import { PLAYER_COLORS } from './config';
import { getCharacter, getWeapon, type CharacterProfile, type WeaponProfile } from './loadout';
import { loadGLB } from './models';
import type { CharacterId, Fighter, PlayerId, WeaponId } from './types';

const armor = (color: number, metalness = 0.72, roughness = 0.32): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

const addBox = (
  parent: THREE.Object3D,
  size: [number, number, number],
  position: [number, number, number],
  material: THREE.Material,
): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const addCylinder = (
  parent: THREE.Object3D,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  position: [number, number, number],
  material: THREE.Material,
  segments = 12,
): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const phase = (progress: number, start: number, end: number): number => clamp01((progress - start) / (end - start));
const smooth = (value: number): number => value * value * (3 - 2 * value);

interface GlowTarget {
  material: THREE.MeshStandardMaterial;
  base: number;
}

interface FlashTarget {
  material: THREE.MeshStandardMaterial;
  intensity: number;
}

interface MechRig {
  body: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftForearm: THREE.Object3D;
  rightForearm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  shield: THREE.Object3D;
  thrusters: THREE.Object3D[];
}

const disposeTree = (root: THREE.Object3D): void => {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of objectMaterials) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
};

const MECH_NODES = [
  'mech', 'torso', 'head', 'leftArm', 'rightArm', 'leftForearm', 'rightForearm',
  'leftLeg', 'rightLeg', 'shield', 'thrusterL', 'thrusterR',
] as const;

export class MechModel {
  readonly group = new THREE.Group();
  private readonly character: CharacterProfile;
  private readonly weapon: WeaponProfile;
  private rig: MechRig;
  private walkPhase = 0;
  private disposed = false;
  private flashTargets: FlashTarget[] = [];
  private glowTargets: GlowTarget[] = [];

  constructor(id: PlayerId, characterId: CharacterId = 'azure', weaponId: WeaponId = 'pulse') {
    this.character = getCharacter(characterId);
    this.weapon = getWeapon(weaponId);
    this.rig = this.buildProceduralRig(id);
    void this.attachBlenderModel(characterId, weaponId);
  }

  private buildProceduralRig(id: PlayerId): MechRig {
    const color = new THREE.Color(PLAYER_COLORS[id]);
    const weaponColor = new THREE.Color(this.weapon.color);
    const bodyMaterial = armor(this.character.bodyColor);
    const secondaryMaterial = armor(this.character.secondaryColor, 0.86, 0.26);
    const accentMaterial = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.72,
      metalness: 0.58,
      roughness: 0.28,
    });
    const weaponMaterial = new THREE.MeshStandardMaterial({
      color: weaponColor,
      emissive: weaponColor,
      emissiveIntensity: 0.9,
      metalness: 0.68,
      roughness: 0.2,
    });
    const darkMaterial = armor(0x0c151d, 0.9, 0.24);
    const thrusterMaterial = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flashTargets = [
      { material: bodyMaterial, intensity: 1.7 },
      { material: secondaryMaterial, intensity: 0.8 },
    ];
    this.glowTargets = [
      { material: accentMaterial, base: 0.72 },
      { material: weaponMaterial, base: 0.9 },
    ];

    const body = new THREE.Group();
    this.group.add(body);
    const silhouetteScale = this.character.silhouette === 'heavy' ? 1.1 : this.character.silhouette === 'light' ? 0.94 : 1;
    body.scale.setScalar(silhouetteScale);

    const torso = new THREE.Group();
    torso.position.y = 2.12;
    body.add(torso);
    addBox(torso, [this.character.silhouette === 'heavy' ? 1.75 : this.character.silhouette === 'light' ? 1.35 : 1.55, 1.2, 0.86], [0, 0, 0], bodyMaterial);
    addBox(torso, [1.2, 0.68, 0.18], [0, 0.08, 0.51], secondaryMaterial);
    addBox(torso, [0.72, 0.1, 0.06], [0, 0.25, 0.63], accentMaterial);
    addBox(torso, [0.18, 0.54, 0.08], [0, -0.16, 0.63], accentMaterial);
    addBox(torso, [1.7, 0.24, 0.94], [0, -0.57, 0], darkMaterial);
    addBox(torso, [0.44, 0.84, 0.58], [-0.94, 0.03, 0], bodyMaterial);
    addBox(torso, [0.44, 0.84, 0.58], [0.94, 0.03, 0], bodyMaterial);
    addBox(torso, [0.12, 0.56, 0.64], [-1.18, 0.05, 0], accentMaterial);
    addBox(torso, [0.12, 0.56, 0.64], [1.18, 0.05, 0], accentMaterial);
    addCylinder(torso, 0.34, 0.34, 0.22, [0, 0.72, 0], darkMaterial);
    if (this.character.silhouette === 'heavy') {
      addBox(torso, [0.7, 0.16, 0.12], [0, 0.48, 0.55], weaponMaterial);
    } else if (this.character.silhouette === 'light') {
      addBox(torso, [0.16, 0.68, 0.5], [-0.78, 0.38, -0.28], secondaryMaterial).rotation.z = -0.28;
      addBox(torso, [0.16, 0.68, 0.5], [0.78, 0.38, -0.28], secondaryMaterial).rotation.z = 0.28;
    }

    const head = new THREE.Group();
    head.position.y = 3.08;
    body.add(head);
    addBox(head, [0.7, 0.52, 0.62], [0, 0, 0], bodyMaterial);
    addBox(head, [0.6, 0.18, 0.08], [0, 0.02, 0.35], accentMaterial);
    addBox(head, [0.16, 0.5, 0.68], [0, 0.18, -0.03], darkMaterial);
    if (this.character.head === 'fins') {
      addBox(head, [0.12, 0.58, 0.42], [-0.34, 0.4, -0.08], secondaryMaterial).rotation.z = -0.32;
      addBox(head, [0.12, 0.58, 0.42], [0.34, 0.4, -0.08], secondaryMaterial).rotation.z = 0.32;
    } else if (this.character.head === 'bulwark') {
      addBox(head, [0.96, 0.18, 0.74], [0, 0.28, 0], secondaryMaterial);
    } else {
      addBox(head, [0.08, 0.42, 0.08], [0.24, 0.48, -0.08], accentMaterial);
    }

    const arms: Record<'left' | 'right', { arm: THREE.Group; forearm: THREE.Group }> = {
      left: { arm: new THREE.Group(), forearm: new THREE.Group() },
      right: { arm: new THREE.Group(), forearm: new THREE.Group() },
    };
    for (const side of [-1, 1] as const) {
      const key = side === -1 ? 'left' : 'right';
      const arm = arms[key].arm;
      const forearm = arms[key].forearm;
      arm.position.set(side * 1.04, 2.48, 0);
      body.add(arm);
      addBox(arm, [0.66, 0.54, 0.76], [0, 0, 0], bodyMaterial);
      addBox(arm, [0.7, 0.12, 0.8], [0, 0.23, 0], accentMaterial);
      addBox(arm, [0.42, 0.7, 0.46], [0, -0.48, 0], secondaryMaterial);
      forearm.position.y = -0.82;
      arm.add(forearm);
      addBox(forearm, [0.54, 0.72, 0.58], [0, -0.25, 0.04], bodyMaterial);
      addBox(forearm, [0.4, 0.42, 0.4], [0, -0.72, 0.1], darkMaterial);
      if (side === 1) {
        if (this.weapon.style === 'blade') {
          addBox(forearm, [0.16, 0.5, 2.25], [0, -0.34, 1.12], weaponMaterial);
          addBox(forearm, [0.34, 0.16, 1.85], [0, -0.34, 1.12], secondaryMaterial);
        } else if (this.weapon.style === 'hammer') {
          addBox(forearm, [0.24, 0.24, 1.1], [0, -0.32, 0.55], secondaryMaterial);
          addBox(forearm, [1.08, 0.82, 0.82], [0, -0.32, 1.22], bodyMaterial);
          addBox(forearm, [1.16, 0.18, 0.9], [0, -0.32, 1.22], weaponMaterial);
        } else {
          addBox(forearm, [0.46, 0.46, 1.18], [0, -0.3, 0.57], secondaryMaterial);
          addCylinder(forearm, 0.14, 0.14, 0.66, [0, -0.3, 1.35], darkMaterial, 10).rotation.x = Math.PI / 2;
        }
      } else {
        addBox(forearm, [0.18, 0.5, 0.62], [-0.34, -0.28, 0.08], accentMaterial);
        if (this.character.silhouette === 'heavy') {
          addBox(forearm, [0.86, 1.18, 0.24], [0, -0.35, 0.42], secondaryMaterial);
        }
      }
    }

    const legs: Record<'left' | 'right', THREE.Group> = { left: new THREE.Group(), right: new THREE.Group() };
    for (const side of [-1, 1] as const) {
      const key = side === -1 ? 'left' : 'right';
      const leg = legs[key];
      const heavy = this.character.silhouette === 'heavy';
      leg.position.set(side * (heavy ? 0.56 : 0.48), 1.42, 0);
      body.add(leg);
      addBox(leg, [heavy ? 0.68 : 0.58, 0.72, 0.64], [0, -0.32, 0], bodyMaterial);
      addCylinder(leg, 0.22, 0.22, 0.62, [0, -0.69, 0], darkMaterial, 10).rotation.z = Math.PI / 2;
      addBox(leg, [heavy ? 0.6 : 0.5, 0.72, 0.56], [0, -1.03, 0.02], secondaryMaterial);
      addBox(leg, [0.16, 0.52, 0.6], [side * (heavy ? 0.34 : 0.28), -1.02, 0.04], accentMaterial);
      addBox(leg, [heavy ? 0.74 : 0.62, 0.28, heavy ? 1.04 : 0.92], [0, -1.39, 0.18], darkMaterial);
    }

    const thrusters: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      addCylinder(torso, 0.22, 0.27, 0.8, [side * 0.52, -0.02, -0.62], darkMaterial, 12).rotation.x = 0.08;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.9, 12, 1, true), thrusterMaterial);
      flame.position.set(side * 0.52, -0.75, -0.67);
      flame.rotation.z = Math.PI;
      torso.add(flame);
      thrusters.push(flame);
    }

    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 2.75, 6, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    shield.position.y = 1.75;
    shield.visible = false;
    body.add(shield);

    return {
      body,
      torso,
      head,
      leftArm: arms.left.arm,
      rightArm: arms.right.arm,
      leftForearm: arms.left.forearm,
      rightForearm: arms.right.forearm,
      leftLeg: legs.left,
      rightLeg: legs.right,
      shield,
      thrusters,
    };
  }

  private async attachBlenderModel(characterId: CharacterId, weaponId: WeaponId): Promise<void> {
    try {
      const scene = await loadGLB(`/models/mech-${characterId}.glb`);
      if (this.disposed) return;
      const found = new Map<string, THREE.Object3D>();
      for (const name of MECH_NODES) {
        const node = name === 'mech' ? scene.getObjectByName(name) ?? scene : scene.getObjectByName(name);
        if (!node) throw new Error(`missing node ${name}`);
        found.set(name, node);
      }
      disposeTree(this.group);
      this.group.clear();
      this.group.add(scene);
      this.flashTargets = [];
      this.glowTargets = [];
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of objectMaterials) {
          if (!(material instanceof THREE.MeshStandardMaterial)) continue;
          if (material.name.startsWith('glow_')) {
            this.glowTargets.push({ material, base: material.emissiveIntensity });
          } else {
            this.flashTargets.push({ material, intensity: 1.15 });
          }
        }
      });
      this.rig = {
        body: found.get('mech')!,
        torso: found.get('torso')!,
        head: found.get('head')!,
        leftArm: found.get('leftArm')!,
        rightArm: found.get('rightArm')!,
        leftForearm: found.get('leftForearm')!,
        rightForearm: found.get('rightForearm')!,
        leftLeg: found.get('leftLeg')!,
        rightLeg: found.get('rightLeg')!,
        shield: found.get('shield')!,
        thrusters: [found.get('thrusterL')!, found.get('thrusterR')!],
      };
      try {
        const weaponScene = await loadGLB(`/models/weapon-${weaponId}.glb`);
        if (!this.disposed) found.get('rightForearm')!.getObjectByName('weaponSocket')?.add(weaponScene);
      } catch {
        // socket stays without a blender weapon
      }
    } catch {
      // keep the procedural rig
    }
  }

  update(fighter: Fighter, dt: number, elapsed: number): void {
    const rig = this.rig;
    const speed = Math.hypot(fighter.velocity.x, fighter.velocity.z);
    const pace = this.character.silhouette === 'light' ? 1.22 : this.character.silhouette === 'heavy' ? 0.82 : 1;
    this.walkPhase += dt * (2.2 + speed * 1.55) * pace;
    this.group.position.set(fighter.position.x, 0, fighter.position.z);
    this.group.rotation.y = fighter.facing;

    rig.body.position.set(0, 0, 0);
    rig.body.rotation.set(0, 0, 0);
    rig.torso.rotation.set(0, 0, 0);
    rig.head.rotation.set(0, 0, 0);
    rig.leftArm.rotation.set(0, 0, -0.06);
    rig.rightArm.rotation.set(0, 0, 0.06);
    rig.leftForearm.rotation.set(-0.12, 0, 0);
    rig.rightForearm.rotation.set(-0.12, 0, 0);
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);
    rig.shield.visible = fighter.state === 'guard';

    const walkAmount = Math.min(1, speed / 4.5);
    const swing = Math.sin(this.walkPhase) * 0.58 * walkAmount;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = -swing * 0.48;
    rig.rightArm.rotation.x = swing * 0.48;
    const heavyStep = this.character.silhouette === 'heavy' ? 0.12 : 0.07;
    rig.body.position.y = Math.abs(Math.sin(this.walkPhase)) * heavyStep * walkAmount + Math.sin(elapsed * 2.4) * 0.018;
    rig.torso.rotation.z = Math.sin(this.walkPhase) * (this.character.silhouette === 'heavy' ? 0.055 : 0.035) * walkAmount;
    if (this.character.silhouette === 'light') rig.body.rotation.x = -0.06 * walkAmount;

    if (fighter.state === 'light' || fighter.state === 'heavy') {
      const heavy = fighter.state === 'heavy';
      const duration = heavy ? this.weapon.heavyDuration : this.weapon.lightDuration;
      const progress = Math.min(1, fighter.stateTime / duration);
      const windEnd = this.weapon.style === 'hammer' ? (heavy ? 0.46 : 0.38) : heavy ? 0.4 : 0.32;
      const wind = smooth(phase(progress, 0, windEnd));
      const strike = smooth(phase(progress, windEnd, windEnd + 0.17));
      const recovery = smooth(phase(progress, windEnd + 0.24, 1));
      const force = 1 - recovery;
      rig.head.rotation.x = -0.08 * wind * force + 0.12 * strike * force;
      rig.leftLeg.rotation.x -= 0.16 * wind * force;
      rig.rightLeg.rotation.x += 0.12 * strike * force;

      if (this.weapon.style === 'blade') {
        if (heavy) {
          const spin = smooth(phase(progress, 0.08, 0.68)) * Math.PI * 2;
          rig.body.rotation.y = spin;
          rig.body.position.y += Math.sin(progress * Math.PI) * 0.2;
          rig.rightArm.rotation.set(-0.5 - 1.15 * strike * force, -0.65 * wind * force, 1.35 * wind * force + 0.3 * strike * force);
          rig.leftArm.rotation.set(-0.8 * strike * force, 0.3 * wind * force, -0.9 * wind * force);
          rig.rightForearm.rotation.x = -0.25 - 0.35 * strike * force;
          rig.torso.rotation.x = 0.16 * wind * force - 0.22 * strike * force;
          rig.torso.rotation.z = -0.16 * spin;
        } else {
          rig.rightArm.rotation.set(-0.45 * wind * force - 1.45 * strike * force, -0.7 * wind * force, 1.3 * wind * force);
          rig.rightForearm.rotation.set(-0.18 - 0.42 * strike * force, 0.2 * wind * force, -0.18 * wind * force);
          rig.leftArm.rotation.set(0.5 * strike * force, 0, -0.45 * wind * force);
          rig.torso.rotation.y = 0.3 * wind * force - 0.92 * strike * force;
          rig.torso.rotation.x = 0.08 + 0.16 * strike * force;
          rig.body.position.z = 0.22 * strike * force;
        }
      } else if (this.weapon.style === 'hammer') {
        const slam = heavy ? 3.85 : 3.35;
        rig.rightArm.rotation.x = -2.7 * wind * force + slam * strike * force;
        rig.leftArm.rotation.x = (heavy ? -2.35 : -0.65) * wind * force + (heavy ? 3.25 : 0.45) * strike * force;
        rig.rightArm.rotation.z = 0.18 * wind * force;
        rig.leftArm.rotation.z = -0.18 * wind * force;
        rig.rightForearm.rotation.x = -0.72 * wind * force + 0.85 * strike * force;
        rig.leftForearm.rotation.x = heavy ? -0.6 * wind * force + 0.5 * strike * force : -0.3 * wind * force;
        rig.torso.rotation.x = -0.32 * wind * force + 0.58 * strike * force;
        rig.body.position.y += (heavy ? 0.18 : 0.08) * wind * force - (heavy ? 0.2 : 0.1) * strike * force;
        rig.body.position.z = (heavy ? 0.34 : 0.18) * strike * force;
        rig.head.rotation.x = -0.18 * wind * force;
      } else if (heavy) {
        rig.rightArm.rotation.set(-2.45 * wind * force + 3.45 * strike * force, -0.35 * wind * force, 0.3 * strike * force);
        rig.leftArm.rotation.set(-1.85 * wind * force + 2.75 * strike * force, 0.3 * wind * force, -0.35 * strike * force);
        rig.rightForearm.rotation.x = -0.85 * wind * force + 0.8 * strike * force;
        rig.leftForearm.rotation.x = -0.6 * wind * force + 0.55 * strike * force;
        rig.torso.rotation.x = -0.26 * wind * force + 0.52 * strike * force;
        rig.torso.rotation.y = 0.38 * wind * force - 0.62 * strike * force;
        rig.body.position.y -= 0.16 * strike * force;
        rig.body.position.z = 0.3 * strike * force;
      } else {
        rig.rightArm.rotation.set(0.55 * wind * force - 2.05 * strike * force, -0.42 * wind * force, 0.22 * wind * force);
        rig.rightForearm.rotation.set(-0.2 - 0.5 * strike * force, 0.12 * wind * force, 0);
        rig.leftArm.rotation.set(0.55 * strike * force, 0, -0.32 * wind * force);
        rig.torso.rotation.y = 0.26 * wind * force - 0.48 * strike * force;
        rig.torso.rotation.x = 0.1 * strike * force;
        rig.body.position.z = 0.24 * strike * force;
      }
    } else if (fighter.state === 'guard') {
      rig.leftArm.rotation.set(-1.28, 0, -0.48);
      rig.rightArm.rotation.set(-1.28, 0, 0.48);
      rig.leftForearm.rotation.x = -0.88;
      rig.rightForearm.rotation.x = -0.88;
      rig.torso.rotation.x = 0.12;
      rig.body.position.y -= 0.12;
      rig.shield.rotation.y = elapsed * 0.7;
    } else if (fighter.state === 'dodge') {
      const progress = Math.min(1, fighter.stateTime / 0.34);
      rig.body.rotation.x = -Math.sin(progress * Math.PI) * 0.92;
      rig.body.position.y += Math.sin(progress * Math.PI) * 0.32;
      rig.leftLeg.rotation.x = -0.8;
      rig.rightLeg.rotation.x = 0.8;
    } else if (fighter.state === 'hitstun') {
      rig.body.rotation.x = -0.24;
      rig.body.rotation.z = Math.sin(fighter.stateTime * 36) * 0.08;
      rig.head.rotation.x = 0.2;
    } else if (fighter.state === 'ko') {
      const progress = Math.min(1, fighter.stateTime / 0.85);
      rig.body.rotation.z = progress * 1.48;
      rig.body.position.y = -progress * 0.48;
      rig.leftArm.rotation.z = -0.6;
      rig.rightArm.rotation.z = 0.6;
    }

    for (const target of this.flashTargets) {
      target.material.emissive.set(fighter.flash > 0 ? 0xffffff : 0x000000);
      target.material.emissiveIntensity = fighter.flash > 0 ? target.intensity : 0;
    }
    for (const target of this.glowTargets) {
      target.material.emissiveIntensity = target.base * (0.85 + Math.sin(elapsed * 5) * 0.2);
    }

    const thrust = fighter.state === 'dodge' ? 1 : 0.18 + walkAmount * 0.7;
    for (let index = 0; index < rig.thrusters.length; index += 1) {
      const flame = rig.thrusters[index];
      flame.scale.y = thrust * (0.82 + Math.sin(elapsed * 24 + index) * 0.16);
      flame.visible = thrust > 0.25;
    }
  }

  dispose(): void {
    this.disposed = true;
    disposeTree(this.group);
  }
}
