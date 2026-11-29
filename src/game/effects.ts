import * as THREE from 'three';
import { getWeapon } from './loadout';
import type { AttackKind, Vec2, WeaponId } from './types';

interface EffectParticle {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  spin: number;
  growth: number;
  baseScale: number;
}

interface EffectPool {
  particles: EffectParticle[];
  cursor: number;
}

const makeSlashGeometry = (arc: number): THREE.BufferGeometry => {
  const vertices: number[] = [];
  const segments = 28;
  const inner = 1.15;
  const outer = 3.25;
  for (let index = 0; index < segments; index += 1) {
    const a = -arc / 2 + (index / segments) * arc;
    const b = -arc / 2 + ((index + 1) / segments) * arc;
    vertices.push(
      Math.sin(a) * inner, 0, Math.cos(a) * inner,
      Math.sin(a) * outer, 0, Math.cos(a) * outer,
      Math.sin(b) * outer, 0, Math.cos(b) * outer,
      Math.sin(a) * inner, 0, Math.cos(a) * inner,
      Math.sin(b) * outer, 0, Math.cos(b) * outer,
      Math.sin(b) * inner, 0, Math.cos(b) * inner,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
};

export class Effects {
  private readonly sparks: EffectPool;
  private readonly rings: EffectPool;
  private readonly slashes: EffectPool;
  private readonly flashes: EffectPool;
  private readonly lowDetail: boolean;
  private readonly slashPoolSize: number;

  constructor(scene: THREE.Scene, lowDetail = false) {
    this.lowDetail = lowDetail;
    this.slashPoolSize = lowDetail ? 6 : 10;
    const sparkGeometry = new THREE.BoxGeometry(0.055, 0.055, 0.32);
    const ringGeometry = new THREE.TorusGeometry(0.72, 0.025, 6, lowDetail ? 32 : 48);
    const lightSlash = makeSlashGeometry(Math.PI * 0.68);
    const heavySlash = makeSlashGeometry(Math.PI * 0.58);
    const flashGeometry = new THREE.IcosahedronGeometry(0.24, 1);
    this.sparks = this.createPool(scene, sparkGeometry, lowDetail ? 120 : 240);
    this.rings = this.createPool(scene, ringGeometry, lowDetail ? 12 : 20);
    this.slashes = {
      particles: [
        ...this.createPool(scene, lightSlash, this.slashPoolSize).particles,
        ...this.createPool(scene, heavySlash, this.slashPoolSize).particles,
      ],
      cursor: 0,
    };
    this.flashes = this.createPool(scene, flashGeometry, lowDetail ? 10 : 20);
  }

  private createPool(scene: THREE.Scene, geometry: THREE.BufferGeometry, count: number): EffectPool {
    const particles: EffectParticle[] = [];
    for (let index = 0; index < count; index += 1) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      scene.add(mesh);
      particles.push({
        mesh,
        velocity: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        gravity: 0,
        spin: 0,
        growth: 0,
        baseScale: 1,
      });
    }
    return { particles, cursor: 0 };
  }

  private take(pool: EffectPool): EffectParticle {
    let particle = pool.particles[pool.cursor];
    for (let offset = 0; offset < pool.particles.length; offset += 1) {
      const candidate = pool.particles[(pool.cursor + offset) % pool.particles.length];
      if (!candidate.mesh.visible) {
        particle = candidate;
        break;
      }
    }
    pool.cursor = (pool.particles.indexOf(particle) + 1) % pool.particles.length;
    return particle;
  }

  private emit(
    pool: EffectPool,
    position: THREE.Vector3,
    color: number,
    life: number,
    scale: number,
    velocity: THREE.Vector3,
    gravity = 0,
    growth = 0,
    spin = 0,
  ): EffectParticle {
    const particle = this.take(pool);
    particle.mesh.position.copy(position);
    particle.mesh.rotation.set(0, 0, 0);
    particle.mesh.scale.setScalar(scale);
    particle.mesh.material.color.setHex(color);
    particle.mesh.material.opacity = 1;
    particle.mesh.visible = true;
    particle.velocity.copy(velocity);
    particle.life = life;
    particle.maxLife = life;
    particle.gravity = gravity;
    particle.growth = growth;
    particle.spin = spin;
    particle.baseScale = scale;
    return particle;
  }

  attack(position: Vec2, facing: number, kind: AttackKind, color: number, weaponId: WeaponId = 'pulse'): void {
    const heavy = kind === 'heavy';
    const weapon = getWeapon(weaponId);
    const poolOffset = heavy ? this.slashPoolSize : 0;
    const slashCount = weapon.style === 'blade' ? 2 : 1;
    const baseScale = (heavy ? weapon.heavyRange : weapon.lightRange) / 3.45;
    for (let index = 0; index < slashCount; index += 1) {
      const particleIndex = poolOffset + ((this.slashes.cursor + index) % this.slashPoolSize);
      const particle = this.slashes.particles[particleIndex];
      particle.mesh.position.set(position.x + Math.sin(facing) * 0.5, 1.5, position.z + Math.cos(facing) * 0.5);
      particle.mesh.rotation.set(0, facing + (index === 1 ? 0.28 : -0.1), 0);
      particle.mesh.scale.setScalar(baseScale * (heavy ? 1.08 : 0.92));
      particle.mesh.material.color.setHex(weapon.style === 'pulse' ? color : weapon.color);
      particle.mesh.material.opacity = heavy ? 0.82 : 0.66;
      particle.mesh.visible = true;
      particle.life = heavy ? 0.24 : 0.17;
      particle.maxLife = particle.life;
      particle.growth = heavy ? 0.5 : 0.25;
      particle.baseScale = baseScale * (heavy ? 1.08 : 0.92);
      particle.velocity.set(0, 0, 0);
      particle.gravity = 0;
      particle.spin = 0;
    }
    this.slashes.cursor = (this.slashes.cursor + slashCount) % this.slashPoolSize;
    if (weapon.style === 'hammer') {
      const origin = new THREE.Vector3(position.x + Math.sin(facing) * 1.2, 0.25, position.z + Math.cos(facing) * 1.2);
      const ring = this.emit(this.rings, origin, weapon.color, 0.36, heavy ? 1.8 : 1.15, new THREE.Vector3(), 0, heavy ? 8 : 5);
      ring.mesh.rotation.x = Math.PI / 2;
    }
  }

  hit(position: Vec2, color: number, heavy: boolean): void {
    const origin = new THREE.Vector3(position.x, 1.65, position.z);
    const count = Math.max(6, Math.round((heavy ? 30 : 16) * (this.lowDetail ? 0.55 : 1)));
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * (heavy ? 10 : 6);
      this.emit(
        this.sparks,
        origin,
        index % 4 === 0 ? 0xffffff : color,
        0.28 + Math.random() * 0.35,
        0.7 + Math.random() * 1.1,
        new THREE.Vector3(Math.sin(angle) * speed, 2 + Math.random() * 6, Math.cos(angle) * speed),
        13,
        0,
        8 + Math.random() * 10,
      );
    }
    const ring = this.emit(this.rings, origin, color, 0.34, heavy ? 1.4 : 0.85, new THREE.Vector3(), 0, heavy ? 6 : 3.5);
    ring.mesh.rotation.x = Math.PI / 2;
    const flash = this.emit(this.flashes, origin, 0xffffff, 0.13, heavy ? 2.2 : 1.2, new THREE.Vector3(), 0, 4);
    flash.mesh.material.opacity = 0.9;
  }

  block(position: Vec2, color: number): void {
    const origin = new THREE.Vector3(position.x, 1.7, position.z);
    const count = this.lowDetail ? 10 : 18;
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      this.emit(
        this.sparks,
        origin,
        index % 3 === 0 ? 0xffffff : color,
        0.25 + Math.random() * 0.2,
        0.7,
        new THREE.Vector3(Math.sin(angle) * 5, 1 + Math.random() * 4, Math.cos(angle) * 5),
        8,
      );
    }
    const ring = this.emit(this.rings, origin, color, 0.38, 1.05, new THREE.Vector3(), 0, 4.5);
    ring.mesh.rotation.set(Math.PI / 2, 0, Math.PI / 6);
  }

  dodgeTrail(position: Vec2, color: number): void {
    const origin = new THREE.Vector3(position.x, 1.1, position.z);
    const count = this.lowDetail ? 2 : 3;
    for (let index = 0; index < count; index += 1) {
      this.emit(
        this.sparks,
        origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random(), (Math.random() - 0.5) * 1.2)),
        color,
        0.22,
        1.3,
        new THREE.Vector3((Math.random() - 0.5) * 1.5, 0.5, (Math.random() - 0.5) * 1.5),
        0,
        -0.5,
      );
    }
  }

  ko(position: Vec2, color: number): void {
    const origin = new THREE.Vector3(position.x, 1.4, position.z);
    const count = this.lowDetail ? 36 : 70;
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 13;
      this.emit(
        this.sparks,
        origin,
        index % 5 === 0 ? 0xffd166 : color,
        0.55 + Math.random() * 0.65,
        0.8 + Math.random() * 1.8,
        new THREE.Vector3(Math.sin(angle) * speed, 3 + Math.random() * 10, Math.cos(angle) * speed),
        14,
        0,
        10,
      );
    }
    const ring = this.emit(this.rings, new THREE.Vector3(position.x, 0.2, position.z), color, 0.7, 1.2, new THREE.Vector3(), 0, 10);
    ring.mesh.rotation.x = Math.PI / 2;
    this.emit(this.flashes, origin, 0xffd166, 0.35, 4.5, new THREE.Vector3(), 0, 10);
  }

  update(dt: number): void {
    for (const pool of [this.sparks, this.rings, this.slashes, this.flashes]) {
      for (const particle of pool.particles) {
        if (!particle.mesh.visible) continue;
        particle.life -= dt;
        if (particle.life <= 0) {
          particle.mesh.visible = false;
          continue;
        }
        particle.velocity.y -= particle.gravity * dt;
        particle.mesh.position.addScaledVector(particle.velocity, dt);
        particle.mesh.rotation.x += particle.spin * dt;
        particle.mesh.rotation.z += particle.spin * 0.7 * dt;
        const progress = 1 - particle.life / particle.maxLife;
        const scale = particle.baseScale + particle.growth * progress;
        particle.mesh.scale.setScalar(scale);
        particle.mesh.material.opacity = Math.max(0, 1 - progress * progress);
      }
    }
  }
}
