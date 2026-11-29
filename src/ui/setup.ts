import { PLAYER_COLORS } from '../game/config';
import type { GameEngine } from '../game/engine';
import {
  AI_DIFFICULTY_LIST,
  CHARACTER_LIST,
  SCENE_LIST,
  WEAPON_LIST,
  cloneSetup,
  DEFAULT_SETUP,
  type CharacterProfile,
  type SceneProfile,
  type WeaponProfile,
} from '../game/loadout';
import type { AiDifficulty, CharacterId, GameMode, PlayerId, SceneId, WeaponId } from '../game/types';
import { CharacterShowcase } from './showcase';

const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing setup element: ${id}`);
  return found as T;
};

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

const characterCard = (character: CharacterProfile): string => `
  <span class="option-topline"><b>${character.name}</b><small>${character.callsign}</small></span>
  <span class="option-trait"><span class="skin-dot" style="--skin-color: ${hex(character.bodyColor)}"></span>${character.trait}</span>
  <span class="option-description">${character.description}</span>
  <span class="option-stats"><span>装甲 <b>${character.health}</b></span><span>速度 <b>${character.moveSpeed.toFixed(1)}</b></span></span>
`;

const weaponCard = (weapon: WeaponProfile): string => `
  <span class="option-topline"><b>${weapon.name}</b><small>${weapon.style.toUpperCase()}</small></span>
  <span class="option-trait"><span class="weapon-dot" style="--weapon-color: ${hex(weapon.color)}"></span>${weapon.description}</span>
  <span class="option-stats"><span>轻击 <b>${weapon.lightDamage}</b></span><span>重击 <b>${weapon.heavyDamage}</b></span></span>
`;

const sceneCard = (scene: SceneProfile): string => `
  <span class="scene-swatch" style="--scene-color: ${hex(scene.accent)}; --scene-floor: ${hex(scene.floor)}"></span>
  <span class="option-topline"><b>${scene.name}</b><small>${scene.sector}</small></span>
  <span class="option-description">${scene.description}</span>
  <span class="scene-status">DEPLOYABLE <i data-lucide="arrow-up-right"></i></span>
`;

export class SetupController {
  private state = cloneSetup(DEFAULT_SETUP);
  private activePlayer: PlayerId = 0;
  private previewKey = '';
  private readonly startButton = element<HTMLButtonElement>('start-button');
  private readonly modeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')];
  private readonly playerTabs = [...document.querySelectorAll<HTMLButtonElement>('[data-player-tab]')];
  private readonly difficultyButtons: HTMLButtonElement[] = [];
  private readonly p2Title = element('p2-setup-title');
  private readonly p2Role = element('p2-setup-role');
  private readonly summary = element('setup-summary');
  private readonly showcase: CharacterShowcase;

  constructor(private readonly engine: GameEngine) {
    this.showcase = new CharacterShowcase(element<HTMLCanvasElement>('character-showcase'));
    const difficultyOptions = element('difficulty-options');
    difficultyOptions.innerHTML = AI_DIFFICULTY_LIST.map((difficulty, index) => `
      <button class="difficulty-button" type="button" data-difficulty="${difficulty.id}" aria-pressed="false">
        <span class="difficulty-top"><b>${difficulty.name}</b><small>${difficulty.callsign}</small></span>
        <span class="difficulty-bars" aria-hidden="true">${[0, 1, 2].map((bar) => `<i class="${bar <= index ? 'active' : ''}"></i>`).join('')}</span>
        <span class="option-description">${difficulty.description}</span>
      </button>
    `).join('');
    for (const button of difficultyOptions.querySelectorAll<HTMLButtonElement>('button')) {
      this.difficultyButtons.push(button);
      button.addEventListener('click', () => this.selectDifficulty(button.dataset.difficulty as AiDifficulty));
    }

    for (const player of [0, 1] as const) {
      const characterOptions = element(`p${player + 1}-character-options`);
      const weaponOptions = element(`p${player + 1}-weapon-options`);
      characterOptions.innerHTML = CHARACTER_LIST.map((character) => `
        <button class="selection-card character-card" type="button" data-character="${character.id}" data-player="${player}" aria-pressed="false">
          ${characterCard(character)}
        </button>
      `).join('');
      weaponOptions.innerHTML = WEAPON_LIST.map((weapon) => `
        <button class="selection-card weapon-card" type="button" data-weapon="${weapon.id}" data-player="${player}" aria-pressed="false">
          ${weaponCard(weapon)}
        </button>
      `).join('');
      for (const button of characterOptions.querySelectorAll<HTMLButtonElement>('button')) {
        button.addEventListener('click', () => this.selectCharacter(player as PlayerId, button.dataset.character as CharacterId));
      }
      for (const button of weaponOptions.querySelectorAll<HTMLButtonElement>('button')) {
        button.addEventListener('click', () => this.selectWeapon(player as PlayerId, button.dataset.weapon as WeaponId));
      }
    }

    const sceneOptions = element('scene-options');
    sceneOptions.innerHTML = SCENE_LIST.map((scene) => `
      <button class="selection-card scene-card" type="button" data-scene="${scene.id}" aria-pressed="false">
        ${sceneCard(scene)}
      </button>
    `).join('');
    for (const button of sceneOptions.querySelectorAll<HTMLButtonElement>('button')) {
      button.addEventListener('click', () => this.selectScene(button.dataset.scene as SceneId));
    }
    for (const button of this.modeButtons) {
      button.addEventListener('click', () => this.selectMode(button.dataset.mode as GameMode));
    }
    for (const button of this.playerTabs) {
      button.addEventListener('click', () => this.selectPlayer(Number(button.dataset.playerTab) as PlayerId));
    }
    this.startButton.addEventListener('click', () => this.engine.start());
    this.sync();
    this.engine.previewSetup(this.state);
  }

  get currentSetup() {
    return cloneSetup(this.state);
  }

  private selectMode(mode: GameMode): void {
    this.state.mode = mode;
    this.changed();
  }

  private selectDifficulty(difficulty: AiDifficulty): void {
    this.state.difficulty = difficulty;
    this.changed();
  }

  private selectPlayer(player: PlayerId): void {
    this.activePlayer = player;
    this.sync();
  }

  private selectCharacter(player: PlayerId, character: CharacterId): void {
    this.state.players[player].character = character;
    this.activePlayer = player;
    this.changed();
  }

  private selectWeapon(player: PlayerId, weapon: WeaponId): void {
    this.state.players[player].weapon = weapon;
    this.activePlayer = player;
    this.changed();
  }

  private selectScene(scene: SceneId): void {
    this.state.scene = scene;
    this.changed();
  }

  private changed(): void {
    this.engine.previewSetup(this.state);
    this.sync();
  }

  private sync(): void {
    for (const button of this.modeButtons) {
      const selected = button.dataset.mode === this.state.mode;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    const ai = this.state.mode === 'ai';
    element('ai-difficulty-section').hidden = !ai;
    for (const button of this.difficultyButtons) {
      const selected = button.dataset.difficulty === this.state.difficulty;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    for (const player of [0, 1] as const) {
      this.syncOptions(element(`p${player + 1}-character-options`), 'character', this.state.players[player].character);
      this.syncOptions(element(`p${player + 1}-weapon-options`), 'weapon', this.state.players[player].weapon);
      element(`p${player + 1}-loadout-editor`).hidden = player !== this.activePlayer;
    }
    for (const button of this.playerTabs) {
      const selected = Number(button.dataset.playerTab) === this.activePlayer;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.textContent = `P${Number(button.dataset.playerTab) + 1}`;
    }
    const touchLayout = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
    this.p2Title.textContent = ai ? 'AI 对手' : '玩家二';
    this.p2Role.textContent = ai ? '智能驾驶员 / 自动应战' : touchLayout ? '本地驾驶员 / 建议使用电脑键盘' : '本地驾驶员 / 方向键操作';
    element('active-player-number').textContent = `0${this.activePlayer + 1}`;
    element('active-player-title').textContent = this.activePlayer === 0 ? '玩家一' : ai ? 'AI 对手' : '玩家二';
    element('active-player-role').textContent = this.activePlayer === 0
      ? touchLayout ? '横屏 · 左侧摇杆移动 · 右侧按钮攻击' : 'WASD 移动 · J/K 攻击'
      : ai ? '智能驾驶员 / 自动应战' : touchLayout ? '本地驾驶员 / 建议使用电脑键盘' : '方向键移动 · 1/2 攻击';
    element('loadout-panel').style.setProperty('--panel-player', PLAYER_COLORS[this.activePlayer]);

    this.syncOptions(element('scene-options'), 'scene', this.state.scene);
    const p1 = CHARACTER_LIST.find((character) => character.id === this.state.players[0].character)!;
    const p2 = CHARACTER_LIST.find((character) => character.id === this.state.players[1].character)!;
    const p1Weapon = WEAPON_LIST.find((weapon) => weapon.id === this.state.players[0].weapon)!;
    const p2Weapon = WEAPON_LIST.find((weapon) => weapon.id === this.state.players[1].weapon)!;
    const scene = SCENE_LIST.find((item) => item.id === this.state.scene)!;
    const difficulty = AI_DIFFICULTY_LIST.find((item) => item.id === this.state.difficulty)!;
    this.summary.textContent = `${ai ? `${difficulty.name}难度人机对战` : '本地双人'} · ${p1.name} / ${p1Weapon.name} VS ${p2.name} / ${p2Weapon.name} · ${scene.name}`;
    this.startButton.querySelector('span')!.textContent = ai ? '启动人机对战' : '启动双人对战';

    const activeLoadout = this.state.players[this.activePlayer];
    const activeCharacter = this.activePlayer === 0 ? p1 : p2;
    const activeWeapon = this.activePlayer === 0 ? p1Weapon : p2Weapon;
    const previewKey = `${this.activePlayer}:${activeLoadout.character}:${activeLoadout.weapon}`;
    if (previewKey !== this.previewKey) {
      this.previewKey = previewKey;
      this.showcase.setLoadout(this.activePlayer, activeLoadout.character, activeLoadout.weapon);
    }
    element('showcase-watermark').textContent = activeCharacter.callsign;
    element('showcase-callsign').textContent = `${activeCharacter.callsign} / UNIT 0${this.activePlayer + 1}`;
    element('showcase-name').textContent = activeCharacter.name;
    element('showcase-trait').textContent = activeCharacter.trait;
    element('showcase-weapon').textContent = activeWeapon.name;
    element('showcase-health').textContent = String(activeCharacter.health);
    element('showcase-speed').textContent = activeCharacter.moveSpeed.toFixed(1);
    element('showcase-health-bar').style.width = `${activeCharacter.health / 1.15}%`;
    element('showcase-speed-bar').style.width = `${activeCharacter.moveSpeed / 7 * 100}%`;
    element('loadout-panel').style.setProperty('--showcase-color', PLAYER_COLORS[this.activePlayer]);
  }

  private syncOptions(container: HTMLElement, key: string, value: string): void {
    for (const button of container.querySelectorAll<HTMLButtonElement>('button')) {
      const selected = button.dataset[key] === value;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }
}
