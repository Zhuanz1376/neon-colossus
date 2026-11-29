import * as THREE from 'three';
import { GAME_CONFIG } from '../game/config';
import { getCharacter } from '../game/loadout';
import { MechModel } from '../game/mech';
import type { CharacterId, Fighter, PlayerId, WeaponId } from '../game/types';

export class CharacterShowcase {
  private readonly canvas: HTMLCanvasElement;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly turntable = new THREE.Group();
  private readonly observer: MutationObserver;
  private mech: MechModel | null = null;
  private character: CharacterId = 'azure';
  private weapon: WeaponId = 'pulse';
  private animationFrame = 0;
  private active = true;
  private lastRender = 0;
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.camera.position.set(4.4, 3.15, 7.6);
    this.camera.lookAt(0, 1.75, 0);
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
      const compact = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, compact ? 1.25 : 1.5));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.25;
    } catch {
      this.renderer = null;
      canvas.hidden = true;
    }

    this.scene.add(new THREE.HemisphereLight(0xc9f4ff, 0x10141d, 2.1));
    const key = new THREE.DirectionalLight(0xe8fbff, 4.2);
    key.position.set(4, 7, 6);
    const rim = new THREE.DirectionalLight(0x36e6ff, 3.4);
    rim.position.set(-5, 3, -4);
    const warm = new THREE.DirectionalLight(0xff8b55, 1.4);
    warm.position.set(4, 2, -3);
    this.scene.add(key, rim, warm);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 2.05, 0.22, 64),
      new THREE.MeshStandardMaterial({ color: 0x101e29, metalness: 0.9, roughness: 0.26 }),
    );
    pedestal.position.y = -0.12;
    const pedestalRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.78, 0.035, 8, 80),
      new THREE.MeshBasicMaterial({ color: 0x36e6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending }),
    );
    pedestalRing.rotation.x = Math.PI / 2;
    pedestalRing.position.y = 0.015;
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.05, 64),
      new THREE.MeshBasicMaterial({ color: 0x36e6ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.01;
    this.turntable.position.y = 0.06;
    this.scene.add(pedestal, pedestalRing, innerRing, this.turntable);

    this.observer = new MutationObserver(() => this.setActive(document.getElementById('start-screen')?.classList.contains('screen-layer--visible') ?? false));
    const startScreen = document.getElementById('start-screen');
    if (startScreen) this.observer.observe(startScreen, { attributes: true, attributeFilter: ['class'] });
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.animate(0);
  }

  setLoadout(player: PlayerId, character: CharacterId, weapon: WeaponId): void {
    this.character = character;
    this.weapon = weapon;
    if (this.mech) {
      this.turntable.remove(this.mech.group);
      this.mech.dispose();
    }
    this.mech = new MechModel(player, character, weapon);
    this.turntable.add(this.mech.group);
    this.turntable.rotation.y = -0.12;
  }

  private setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    cancelAnimationFrame(this.animationFrame);
    if (active) this.animate(performance.now());
  }

  private resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(width, height, false);
  }

  private makeFighter(character: CharacterId, weapon: WeaponId): Fighter {
    return {
      id: 0,
      character,
      weapon,
      position: { x: 0, z: 0 },
      velocity: { x: 0, z: 0 },
      facing: 0,
      health: getCharacter(character).health,
      energy: GAME_CONFIG.maxEnergy,
      state: 'idle',
      stateTime: 0,
      lightCooldown: 0,
      heavyCooldown: 0,
      dodgeCooldown: 0,
      invulnerable: 0,
      hitRegistered: false,
      strikeRegistered: false,
      flash: 0,
      wins: 0,
      stats: { damage: 0, hits: 0, blocks: 0, dodges: 0 },
    };
  }

  private animate = (now: number): void => {
    if (!this.active) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    if (document.body.classList.contains('orientation-blocked')) return;
    if (now - this.lastRender < 1000 / 30) return;
    const dt = this.lastRender === 0 ? 0.016 : Math.min((now - this.lastRender) / 1000, 0.05);
    this.lastRender = now;
    this.elapsed += dt;
    this.turntable.rotation.y = -0.12 + Math.sin(this.elapsed * 0.42) * 0.24;
    if (this.mech) this.mech.update(this.makeFighter(this.character, this.weapon), dt, this.elapsed);
    this.renderer?.render(this.scene, this.camera);
  };

  dispose(): void {
    this.active = false;
    cancelAnimationFrame(this.animationFrame);
    this.observer.disconnect();
    this.mech?.dispose();
    this.renderer?.dispose();
  }
}
