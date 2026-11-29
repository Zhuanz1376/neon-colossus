export type PlayerId = 0 | 1;
export type FighterState = 'idle' | 'run' | 'light' | 'heavy' | 'guard' | 'dodge' | 'hitstun' | 'ko';
export type MatchPhase = 'menu' | 'countdown' | 'fighting' | 'roundOver' | 'matchOver';
export type AttackKind = 'light' | 'heavy';
export type GameMode = 'ai' | 'local';
export type AiDifficulty = 'rookie' | 'veteran' | 'ace';
export type CharacterId = 'azure' | 'ember' | 'bastion';
export type WeaponId = 'pulse' | 'blade' | 'hammer';
export type SceneId = 'ufo' | 'reactor' | 'glacier';

export interface FighterLoadout {
  character: CharacterId;
  weapon: WeaponId;
}

export interface GameSetup {
  mode: GameMode;
  difficulty: AiDifficulty;
  players: [FighterLoadout, FighterLoadout];
  scene: SceneId;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface FighterInput {
  moveX: number;
  moveZ: number;
  light: boolean;
  heavy: boolean;
  guard: boolean;
  dodge: boolean;
}

export interface FighterStats {
  damage: number;
  hits: number;
  blocks: number;
  dodges: number;
}

export interface Fighter {
  id: PlayerId;
  character: CharacterId;
  weapon: WeaponId;
  position: Vec2;
  velocity: Vec2;
  facing: number;
  health: number;
  energy: number;
  state: FighterState;
  stateTime: number;
  lightCooldown: number;
  heavyCooldown: number;
  dodgeCooldown: number;
  invulnerable: number;
  hitRegistered: boolean;
  strikeRegistered: boolean;
  flash: number;
  wins: number;
  stats: FighterStats;
}

export type CombatEvent =
  | { type: 'countdown'; value: number }
  | { type: 'roundStart' }
  | { type: 'attack'; player: PlayerId; kind: AttackKind; weapon: WeaponId; position: Vec2; facing: number }
  | { type: 'strike'; player: PlayerId; kind: AttackKind; weapon: WeaponId; position: Vec2; facing: number }
  | { type: 'hit'; player: PlayerId; target: PlayerId; kind: AttackKind; weapon: WeaponId; damage: number; position: Vec2 }
  | { type: 'blocked'; player: PlayerId; target: PlayerId; position: Vec2 }
  | { type: 'dodged'; player: PlayerId; target: PlayerId; position: Vec2 }
  | { type: 'dodge'; player: PlayerId; position: Vec2; facing: number }
  | { type: 'guardBreak'; player: PlayerId; target: PlayerId; position: Vec2 }
  | { type: 'ko'; player: PlayerId; target: PlayerId; position: Vec2 }
  | { type: 'roundEnd'; winner: PlayerId | null; reason: 'ko' | 'time' }
  | { type: 'matchEnd'; winner: PlayerId };

export interface CombatSnapshot {
  fighters: [Fighter, Fighter];
  phase: MatchPhase;
  round: number;
  timeLeft: number;
  countdown: number;
}
