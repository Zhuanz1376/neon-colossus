import type { AiDifficulty, CharacterId, FighterLoadout, GameSetup, SceneId, WeaponId } from './types';

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  callsign: string;
  description: string;
  trait: string;
  health: number;
  moveSpeed: number;
  damageTaken: number;
  bodyColor: number;
  secondaryColor: number;
  silhouette: 'balanced' | 'light' | 'heavy';
  head: 'visor' | 'fins' | 'bulwark';
}

export interface WeaponProfile {
  id: WeaponId;
  name: string;
  description: string;
  style: 'pulse' | 'blade' | 'hammer';
  color: number;
  lightDamage: number;
  heavyDamage: number;
  lightRange: number;
  heavyRange: number;
  lightArc: number;
  heavyArc: number;
  lightActiveStart: number;
  lightActiveEnd: number;
  lightDuration: number;
  heavyActiveStart: number;
  heavyActiveEnd: number;
  heavyDuration: number;
  lightCooldown: number;
  heavyCooldown: number;
  heavyEnergy: number;
  lightKnockback: number;
  heavyKnockback: number;
}

export interface AiDifficultyProfile {
  id: AiDifficulty;
  name: string;
  callsign: string;
  description: string;
  reactionDelay: number;
  decisionInterval: number;
  dodgeThreshold: number;
  guardThreshold: number;
  aggression: number;
  rangeScale: number;
  movementScale: number;
  strafeScale: number;
}

export interface SceneProfile {
  id: SceneId;
  name: string;
  sector: string;
  description: string;
  background: number;
  fog: number;
  floor: number;
  hull: number;
  accent: number;
  hemisphere: number;
  key: number;
  rim: number;
  under: number;
}

export const CHARACTER_LIST: CharacterProfile[] = [
  {
    id: 'azure',
    name: '苍蓝先锋',
    callsign: 'AZURE',
    description: '均衡型机体，移动稳定，适合新手驾驶员。',
    trait: '均衡装甲',
    health: 100,
    moveSpeed: 6.4,
    damageTaken: 1,
    bodyColor: 0x9aacb8,
    secondaryColor: 0x20313d,
    silhouette: 'balanced',
    head: 'visor',
  },
  {
    id: 'ember',
    name: '赤焰游侠',
    callsign: 'EMBER',
    description: '轻型高速机体，靠灵活走位和快速连击取胜。',
    trait: '高速轻甲',
    health: 95,
    moveSpeed: 6.9,
    damageTaken: 1.05,
    bodyColor: 0xb7a49b,
    secondaryColor: 0x3a2522,
    silhouette: 'light',
    head: 'fins',
  },
  {
    id: 'bastion',
    name: '堡垒重装',
    callsign: 'BASTION',
    description: '重型装甲机体，速度较慢，但能承受更多伤害。',
    trait: '重装减伤',
    health: 115,
    moveSpeed: 5.9,
    damageTaken: 0.9,
    bodyColor: 0x7f8f99,
    secondaryColor: 0x27333b,
    silhouette: 'heavy',
    head: 'bulwark',
  },
];

export const WEAPON_LIST: WeaponProfile[] = [
  {
    id: 'pulse',
    name: '脉冲拳套',
    description: '标准拳套，伤害与速度均衡。',
    style: 'pulse',
    color: 0x36e6ff,
    lightDamage: 9,
    heavyDamage: 19,
    lightRange: 3.15,
    heavyRange: 3.75,
    lightArc: Math.PI * 0.68,
    heavyArc: Math.PI * 0.56,
    lightActiveStart: 0.12,
    lightActiveEnd: 0.23,
    lightDuration: 0.4,
    heavyActiveStart: 0.3,
    heavyActiveEnd: 0.43,
    heavyDuration: 0.74,
    lightCooldown: 0.43,
    heavyCooldown: 0.92,
    heavyEnergy: 12,
    lightKnockback: 5.8,
    heavyKnockback: 10.5,
  },
  {
    id: 'blade',
    name: '离子刃',
    description: '高速斩击，范围更宽，冷却更短。',
    style: 'blade',
    color: 0xffd166,
    lightDamage: 7,
    heavyDamage: 16,
    lightRange: 3,
    heavyRange: 3.5,
    lightArc: Math.PI * 0.82,
    heavyArc: Math.PI * 0.76,
    lightActiveStart: 0.1,
    lightActiveEnd: 0.2,
    lightDuration: 0.34,
    heavyActiveStart: 0.24,
    heavyActiveEnd: 0.37,
    heavyDuration: 0.62,
    lightCooldown: 0.34,
    heavyCooldown: 0.78,
    heavyEnergy: 10,
    lightKnockback: 4.6,
    heavyKnockback: 8.2,
  },
  {
    id: 'hammer',
    name: '震荡重锤',
    description: '重型打击，伤害高、前摇长、击退强。',
    style: 'hammer',
    color: 0xff6b35,
    lightDamage: 11,
    heavyDamage: 24,
    lightRange: 3.45,
    heavyRange: 4.1,
    lightArc: Math.PI * 0.52,
    heavyArc: Math.PI * 0.48,
    lightActiveStart: 0.16,
    lightActiveEnd: 0.28,
    lightDuration: 0.46,
    heavyActiveStart: 0.36,
    heavyActiveEnd: 0.5,
    heavyDuration: 0.86,
    lightCooldown: 0.58,
    heavyCooldown: 1.12,
    heavyEnergy: 16,
    lightKnockback: 7.2,
    heavyKnockback: 13,
  },
];

export const AI_DIFFICULTY_LIST: AiDifficultyProfile[] = [
  {
    id: 'rookie',
    name: '新兵',
    callsign: 'CADET',
    description: '反应从容，攻击留有空档，适合熟悉操作。',
    reactionDelay: 0.24,
    decisionInterval: 0.72,
    dodgeThreshold: 0.82,
    guardThreshold: 0.55,
    aggression: 0.42,
    rangeScale: 0.96,
    movementScale: 0.78,
    strafeScale: 0.42,
  },
  {
    id: 'veteran',
    name: '精英',
    callsign: 'VETERAN',
    description: '会抓攻击前摇，兼顾进攻、防御与走位。',
    reactionDelay: 0.12,
    decisionInterval: 0.42,
    dodgeThreshold: 0.58,
    guardThreshold: 0.34,
    aggression: 0.68,
    rangeScale: 0.85,
    movementScale: 0.92,
    strafeScale: 0.72,
  },
  {
    id: 'ace',
    name: '王牌',
    callsign: 'ACE',
    description: '极速反应，主动压制，精准闪避与连续重击。',
    reactionDelay: 0.045,
    decisionInterval: 0.24,
    dodgeThreshold: 0.28,
    guardThreshold: 0.12,
    aggression: 0.92,
    rangeScale: 0.77,
    movementScale: 1,
    strafeScale: 1,
  },
];

export const SCENE_LIST: SceneProfile[] = [
  {
    id: 'ufo',
    name: 'UFO 悬浮环',
    sector: 'SECTOR 07',
    description: '经典深空悬浮擂台，视野开阔。',
    background: 0x050a11,
    fog: 0x050a11,
    floor: 0x10202b,
    hull: 0x172733,
    accent: 0x36e6ff,
    hemisphere: 0x9fdcff,
    key: 0xd9f3ff,
    rim: 0x2fb9d6,
    under: 0x24c9e8,
  },
  {
    id: 'reactor',
    name: '赤核反应堆',
    sector: 'SECTOR 12',
    description: '熔岩能量核心上的工业决战平台。',
    background: 0x120807,
    fog: 0x160a08,
    floor: 0x2a1917,
    hull: 0x2c2322,
    accent: 0xff6b35,
    hemisphere: 0xffc09a,
    key: 0xffe1c7,
    rim: 0xff4d2e,
    under: 0xff3b18,
  },
  {
    id: 'glacier',
    name: '极地冰环',
    sector: 'SECTOR 03',
    description: '冰晶环绕的寒冷实验场，地面反光更强。',
    background: 0x061018,
    fog: 0x081822,
    floor: 0x18313d,
    hull: 0x233943,
    accent: 0x8cecff,
    hemisphere: 0xc8f4ff,
    key: 0xe7fbff,
    rim: 0x4fb9d6,
    under: 0x46d9ff,
  },
];

const characterMap = Object.fromEntries(CHARACTER_LIST.map((character) => [character.id, character])) as Record<CharacterId, CharacterProfile>;
const weaponMap = Object.fromEntries(WEAPON_LIST.map((weapon) => [weapon.id, weapon])) as Record<WeaponId, WeaponProfile>;
const sceneMap = Object.fromEntries(SCENE_LIST.map((scene) => [scene.id, scene])) as Record<SceneId, SceneProfile>;
const difficultyMap = Object.fromEntries(AI_DIFFICULTY_LIST.map((difficulty) => [difficulty.id, difficulty])) as Record<AiDifficulty, AiDifficultyProfile>;

export const getAiDifficulty = (id: AiDifficulty): AiDifficultyProfile => difficultyMap[id];
export const getCharacter = (id: CharacterId): CharacterProfile => characterMap[id];
export const getWeapon = (id: WeaponId): WeaponProfile => weaponMap[id];
export const getScene = (id: SceneId): SceneProfile => sceneMap[id];

export const DEFAULT_SETUP: GameSetup = {
  mode: 'ai',
  difficulty: 'veteran',
  players: [
    { character: 'azure', weapon: 'pulse' },
    { character: 'ember', weapon: 'pulse' },
  ],
  scene: 'ufo',
};

export const cloneSetup = (setup: GameSetup): GameSetup => ({
  mode: setup.mode,
  difficulty: setup.difficulty,
  scene: setup.scene,
  players: [
    { ...setup.players[0] },
    { ...setup.players[1] },
  ],
});

export const sameLoadout = (a: FighterLoadout, b: FighterLoadout): boolean =>
  a.character === b.character && a.weapon === b.weapon;
