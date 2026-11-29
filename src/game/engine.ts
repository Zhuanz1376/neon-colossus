import * as THREE from 'three';
import { AiController } from './ai';
import { Arena } from './arena';
import { GameAudio } from './audio';
import { CombatSimulation } from './combat';
import { GAME_CONFIG, PLAYER_COLORS } from './config';
import { Effects } from './effects';
import { InputManager } from './input';
import { cloneSetup, DEFAULT_SETUP, sameLoadout } from './loadout';
import { MechModel } from './mech';
import type { CombatEvent, GameSetup } from './types';
import type { HUD } from '../ui/hud';

export class GameEngine {
  private readonly simulation = new CombatSimulation();
  private readonly audio = new GameAudio();
  private readonly input: InputManager;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 260);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly arena: Arena;
  private readonly effects: Effects;
  private readonly cameraTarget = new THREE.Vector3(0, 0.8, 0);
  private readonly hemisphereLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly underLight: THREE.PointLight;
  private readonly hud: HUD;
  private setup = cloneSetup(DEFAULT_SETUP);
  private mechs: [MechModel, MechModel];
  private ai = new AiController(this.setup.difficulty);
  private paused = false;
  private pausedBeforeHelp = false;
  private elapsed = 0;
  private lastFrame = 0;
  private shake = 0;
  private hitStop = 0;
  private trailTimer: [number, number] = [0, 0];
  private animationFrame = 0;
  private readonly compactDevice: boolean;
  private readonly qualityRatios: number[];
  private qualityIndex = 3;
  private qualityElapsed = 0;
  private qualityFrames = 0;
  private qualityWarmup = 0;
  private lastHudUpdate = 0;
  private readonly contactShadows: [THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>, THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>];
  private readonly desiredCameraPosition = new THREE.Vector3();
  private readonly desiredCameraTarget = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, hud: HUD) {
    this.hud = hud;
    const urlParams = new URLSearchParams(window.location.search);
    this.compactDevice = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
    const lowfx = urlParams.get('lowfx') === '1' || this.compactDevice;
    const countdownParam = Number(urlParams.get('countdown'));
    this.qualityRatios = this.compactDevice ? [0.85, 1, 1.25, 1.5, 1.75] : [1, 1.25, 1.5, 1.75];
    if (!this.compactDevice) this.qualityIndex = 2;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.shadowMap.enabled = !lowfx;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    document.body.dataset.renderScale = this.currentPixelRatio.toFixed(2);

    this.camera.position.set(0, 20, 24);
    this.camera.lookAt(this.cameraTarget);

    this.hemisphereLight = new THREE.HemisphereLight(0x9fdcff, 0x071018, 1.45);
    this.scene.add(this.hemisphereLight);
    this.keyLight = new THREE.DirectionalLight(0xd9f3ff, 3.1);
    this.keyLight.position.set(-9, 19, 11);
    this.keyLight.castShadow = !lowfx;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -17;
    this.keyLight.shadow.camera.right = 17;
    this.keyLight.shadow.camera.top = 17;
    this.keyLight.shadow.camera.bottom = -17;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 55;
    this.keyLight.shadow.bias = -0.0004;
    this.scene.add(this.keyLight);
    this.rimLight = new THREE.DirectionalLight(0x2fb9d6, 1.5);
    this.rimLight.position.set(10, 8, -14);
    this.scene.add(this.rimLight);
    this.underLight = new THREE.PointLight(0x24c9e8, 45, 30, 2);
    this.underLight.position.set(0, -3, 0);
    this.scene.add(this.underLight);

    this.arena = new Arena(this.scene, this.setup.scene, this.compactDevice);
    this.applySceneLighting();
    this.mechs = this.createMechs();
    this.effects = new Effects(this.scene, lowfx);
    const shadowGeometry = new THREE.CircleGeometry(0.95, 32);
    const makeContactShadow = (): THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial> => {
      const shadow = new THREE.Mesh(shadowGeometry, new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.14;
      shadow.visible = lowfx;
      this.scene.add(shadow);
      return shadow;
    };
    this.contactShadows = [makeContactShadow(), makeContactShadow()];

    this.input = new InputManager({
      pause: () => this.togglePause(),
      restart: () => this.restart(),
      mute: () => this.toggleMute(),
      fullscreen: () => void this.toggleFullscreen(),
      help: () => this.toggleHelp(),
    });

    window.addEventListener('resize', this.resize);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('blur', this.onBlur);
    if (Number.isFinite(countdownParam) && countdownParam > 0) {
      (GAME_CONFIG as { countdownDuration: number }).countdownDuration = Math.min(countdownParam, GAME_CONFIG.countdownDuration);
    }
    if (urlParams.has('debug')) {
      (window as unknown as { __mech?: GameEngine }).__mech = this;
    }
    this.resize();
    this.simulation.returnToMenu(this.setup);
    this.hud.update(this.simulation);
    this.animationFrame = requestAnimationFrame(this.frame);
  }

  private createMechs(): [MechModel, MechModel] {
    return [0, 1].map((id) => {
      const mech = new MechModel(id as 0 | 1, this.setup.players[id].character, this.setup.players[id].weapon);
      this.scene.add(mech.group);
      return mech;
    }) as [MechModel, MechModel];
  }

  private rebuildMechs(): void {
    for (const mech of this.mechs) {
      this.scene.remove(mech.group);
      mech.dispose();
    }
    this.mechs = this.createMechs();
  }

  private applySceneLighting(): void {
    const profile = this.arena.currentProfile;
    this.hemisphereLight.color.set(profile.hemisphere);
    this.hemisphereLight.groundColor.set(profile.background);
    this.keyLight.color.set(profile.key);
    this.rimLight.color.set(profile.rim);
    this.underLight.color.set(profile.under);
  }

  previewSetup(setup: GameSetup): void {
    const next = cloneSetup(setup);
    const sceneChanged = next.scene !== this.setup.scene;
    const mechsChanged = !sameLoadout(next.players[0], this.setup.players[0]) || !sameLoadout(next.players[1], this.setup.players[1]);
    this.setup = next;
    if (sceneChanged) {
      this.arena.setScene(next.scene);
      this.applySceneLighting();
    }
    if (mechsChanged) this.rebuildMechs();
    if (sceneChanged || mechsChanged || next.mode !== this.simulation.currentSetup.mode || next.difficulty !== this.simulation.currentSetup.difficulty) {
      this.simulation.returnToMenu(next);
      this.input.clear();
    }
  }

  start(): void {
    this.audio.unlock();
    this.ai = new AiController(this.setup.difficulty);
    this.simulation.startMatch(this.setup);
    this.paused = false;
    this.pausedBeforeHelp = false;
    this.hitStop = 0;
    this.shake = 0;
    this.hud.hideMenu();
    this.hud.hideResult();
    this.hud.showHelp(false);
    this.hud.setPaused(false);
    this.input.clear();
    document.body.classList.add('combat-active');
    document.body.classList.remove('combat-paused');
  }

  restart(): void {
    this.start();
  }

  returnToMenu(): void {
    this.paused = false;
    this.pausedBeforeHelp = false;
    this.hitStop = 0;
    this.shake = 0;
    this.ai = new AiController(this.setup.difficulty);
    this.simulation.returnToMenu(this.setup);
    this.hud.hideResult();
    this.hud.showHelp(false);
    this.hud.setPaused(false);
    this.hud.showMenu();
    this.input.clear();
    document.body.classList.remove('combat-active', 'combat-paused');
  }

  togglePause(): void {
    if (this.hud.helpOpen) {
      this.toggleHelp(false);
      return;
    }
    if (this.simulation.phase === 'menu' || this.simulation.phase === 'matchOver') return;
    this.paused = !this.paused;
    this.hud.setPaused(this.paused);
    this.input.clear();
    document.body.classList.toggle('combat-paused', this.paused);
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.hud.setPaused(false);
    this.input.clear();
    document.body.classList.remove('combat-paused');
  }

  toggleHelp(open?: boolean): void {
    const shouldOpen = open ?? !this.hud.helpOpen;
    if (shouldOpen) {
      this.pausedBeforeHelp = this.paused;
      this.paused = true;
    } else {
      this.paused = this.pausedBeforeHelp;
      this.hud.setPaused(this.paused);
    }
    this.hud.showHelp(shouldOpen);
    this.input.clear();
    document.body.classList.toggle('combat-paused', this.paused);
  }

  toggleMute(): void {
    this.audio.unlock();
    this.hud.setSoundMuted(this.audio.toggleMute());
  }

  playUiSound(kind: 'select' | 'confirm' | 'back' = 'select'): void {
    this.audio.unlock();
    this.audio.ui(kind);
  }

  setTouchMove(x: number, z: number): void {
    this.input.setVirtualMove(0, x, z);
  }

  setTouchHeld(action: 'light' | 'heavy' | 'guard' | 'dodge', held: boolean): void {
    this.input.setVirtualHeld(0, action, held);
  }

  pressTouch(action: 'light' | 'heavy' | 'guard' | 'dodge'): void {
    this.input.pressVirtual(0, action);
  }

  releaseTouch(action: 'light' | 'heavy' | 'guard' | 'dodge'): void {
    this.input.releaseVirtual(0, action);
  }

  async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      this.hud.announce('当前浏览器未允许全屏', 'yellow', 1800);
    }
  }

  private onFullscreenChange = (): void => {
    this.hud.setFullscreen(Boolean(document.fullscreenElement));
    this.resize();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden && this.simulation.phase !== 'menu' && this.simulation.phase !== 'matchOver' && !this.paused) {
      this.paused = true;
      this.hud.setPaused(true);
      this.input.clear();
      document.body.classList.add('combat-paused');
    }
  };

  private onBlur = (): void => {
    if (this.simulation.phase !== 'menu' && this.simulation.phase !== 'matchOver' && !this.paused && !this.hud.helpOpen) {
      this.paused = true;
      this.hud.setPaused(true);
      this.input.clear();
      document.body.classList.add('combat-paused');
    }
  };

  private get currentPixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.qualityRatios[this.qualityIndex]);
  }

  private resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.fov = width / height < 1.25 ? 55 : 46;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.setSize(width, height, false);
  };

  private updateAdaptiveQuality(frameMs: number): void {
    if (document.hidden || frameMs > 250) return;
    this.qualityWarmup += frameMs;
    if (this.qualityWarmup < 2500) return;
    this.qualityElapsed += frameMs;
    this.qualityFrames += 1;
    if (this.qualityElapsed < 2200) return;
    const fps = this.qualityFrames * 1000 / this.qualityElapsed;
    let nextIndex = this.qualityIndex;
    if (fps < 26) nextIndex -= 1;
    else if (fps > 52) nextIndex += 1;
    nextIndex = Math.max(0, Math.min(this.qualityRatios.length - 1, nextIndex));
    if (nextIndex !== this.qualityIndex) {
      this.qualityIndex = nextIndex;
      this.renderer.setPixelRatio(this.currentPixelRatio);
      this.resize();
      document.body.dataset.renderScale = this.currentPixelRatio.toFixed(2);
    }
    this.qualityElapsed = 0;
    this.qualityFrames = 0;
  }

  private frame = (now: number): void => {
    const frameMs = this.lastFrame === 0 ? 16.67 : now - this.lastFrame;
    const dt = this.lastFrame === 0 ? 0.016 : Math.min(frameMs / 1000, 0.05);
    this.lastFrame = now;
    if (document.body.classList.contains('orientation-blocked')) {
      this.animationFrame = requestAnimationFrame(this.frame);
      return;
    }
    this.elapsed += dt;
    this.updateAdaptiveQuality(frameMs);

    if (!this.paused) {
      if (this.hitStop > 0) {
        this.hitStop -= dt;
      } else {
        const inputs = this.input.read();
        if (this.setup.mode === 'ai') {
          inputs[1] = this.ai.update(this.simulation.fighters[1], this.simulation.fighters[0], dt, this.elapsed);
        }
        this.simulation.update(dt, inputs);
      }
      for (const event of this.simulation.drainEvents()) this.handleEvent(event);
    } else {
      this.input.read();
    }

    this.arena.update(this.elapsed);
    for (let id = 0; id < 2; id += 1) {
      const fighter = this.simulation.fighters[id];
      this.mechs[id].update(fighter, this.paused ? 0 : dt, this.elapsed);
      this.trailTimer[id] -= dt;
      if (fighter.state === 'dodge' && this.trailTimer[id] <= 0 && !this.paused) {
        this.effects.dodgeTrail(fighter.position, Number.parseInt(PLAYER_COLORS[id].slice(1), 16));
        this.trailTimer[id] = 0.035;
      }
      const shadow = this.contactShadows[id];
      shadow.position.set(fighter.position.x, 0.14, fighter.position.z);
      shadow.scale.setScalar(fighter.state === 'dodge' ? 0.72 : 1);
      shadow.material.opacity = fighter.state === 'ko' ? 0.12 : 0.28;
    }
    this.effects.update(this.paused ? dt * 0.15 : dt);
    this.updateCamera(dt);
    if (now - this.lastHudUpdate >= 1000 / 30) {
      this.hud.update(this.simulation);
      this.lastHudUpdate = now;
    }
    this.renderer.render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame(this.frame);
  };

  private updateCamera(dt: number): void {
    const [a, b] = this.simulation.fighters;
    const midX = (a.position.x + b.position.x) * 0.06;
    const midZ = (a.position.z + b.position.z) * 0.045;
    const separation = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
    const menuDistance = this.simulation.phase === 'menu' ? 4 : 0;
    this.desiredCameraPosition.set(midX, 20 + Math.max(0, separation - 8) * 0.08, 24 + midZ + menuDistance);
    this.desiredCameraTarget.set(midX, 0.8, midZ);
    const smoothing = 1 - Math.exp(-3.5 * dt);
    this.camera.position.lerp(this.desiredCameraPosition, smoothing);
    this.cameraTarget.lerp(this.desiredCameraTarget, smoothing);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.2);
      const strength = this.shake * 0.18;
      this.camera.position.x += (Math.random() - 0.5) * strength;
      this.camera.position.y += (Math.random() - 0.5) * strength;
      this.camera.position.z += (Math.random() - 0.5) * strength;
    }
    this.camera.lookAt(this.cameraTarget);
  }

  private handleEvent(event: CombatEvent): void {
    switch (event.type) {
      case 'countdown':
        this.audio.countdown(event.value);
        this.hud.countdown(event.value);
        break;
      case 'roundStart':
        this.audio.roundStart();
        this.hud.roundStart();
        break;
      case 'attack':
        this.audio.swing(event.weapon);
        break;
      case 'strike':
        if (event.kind === 'heavy') this.audio.heavy(event.weapon);
        else this.audio.light(event.weapon);
        this.effects.attack(event.position, event.facing, event.kind, Number.parseInt(PLAYER_COLORS[event.player].slice(1), 16), event.weapon);
        break;
      case 'hit': {
        const color = Number.parseInt(PLAYER_COLORS[event.target].slice(1), 16);
        const heavy = event.kind === 'heavy';
        this.audio.hit(heavy, event.weapon);
        this.effects.hit(event.position, color, heavy);
        this.hud.damageFlash(event.target);
        this.shake = Math.max(this.shake, heavy ? 0.75 : 0.36);
        this.hitStop = Math.max(this.hitStop, heavy ? 0.065 : 0.03);
        break;
      }
      case 'blocked':
        this.audio.block();
        this.effects.block(event.position, Number.parseInt(PLAYER_COLORS[event.player].slice(1), 16));
        this.shake = Math.max(this.shake, 0.18);
        break;
      case 'dodged':
        this.hud.announce('PERFECT DODGE', event.player === 0 ? 'cyan' : 'orange', 650);
        break;
      case 'dodge':
        this.audio.dodge();
        break;
      case 'guardBreak':
        this.audio.guardBreak();
        this.effects.block(event.position, 0xffd166);
        this.hud.damageFlash(event.player);
        this.shake = Math.max(this.shake, 0.45);
        break;
      case 'ko':
        this.audio.ko();
        this.effects.ko(event.position, Number.parseInt(PLAYER_COLORS[event.target].slice(1), 16));
        this.hud.damageFlash(event.target);
        this.shake = 1.2;
        this.hitStop = 0.11;
        break;
      case 'roundEnd':
        this.audio.roundEnd();
        this.hud.roundEnd(event.winner, event.reason);
        break;
      case 'matchEnd':
        this.hud.showResult(this.simulation, event.winner);
        document.body.classList.remove('combat-active', 'combat-paused');
        break;
    }
  }

  get currentPhase(): string {
    return this.simulation.phase;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get currentSetup(): GameSetup {
    return cloneSetup(this.setup);
  }

  dispose(): void {
    cancelAnimationFrame(this.animationFrame);
    this.input.dispose();
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('blur', this.onBlur);
    for (const mech of this.mechs) mech.dispose();
    this.renderer.dispose();
  }
}
