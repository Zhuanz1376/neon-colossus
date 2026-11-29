import { describe, expect, it } from 'vitest';
import { CombatSimulation, emptyInput } from '../src/game/combat';
import { GAME_CONFIG } from '../src/game/config';
import { cloneSetup, DEFAULT_SETUP, getCharacter, getWeapon } from '../src/game/loadout';
import type { FighterInput, GameSetup } from '../src/game/types';

const noInput = (): [FighterInput, FighterInput] => [emptyInput(), emptyInput()];

const baselineSetup = (): GameSetup => {
  const setup = cloneSetup(DEFAULT_SETUP);
  setup.players[1].character = 'azure';
  return setup;
};

const step = (simulation: CombatSimulation, seconds: number, inputs = noInput()): void => {
  const frames = Math.ceil(seconds / 0.05);
  for (let index = 0; index < frames; index += 1) simulation.update(0.05, inputs);
};

const fightingSimulation = (setup: GameSetup = baselineSetup()): CombatSimulation => {
  const simulation = new CombatSimulation();
  simulation.startMatch(setup);
  step(simulation, 3.25);
  expect(simulation.phase).toBe('fighting');
  return simulation;
};

describe('combat simulation', () => {
  it('starts with a countdown and then enters combat', () => {
    const simulation = new CombatSimulation();
    simulation.startMatch();
    expect(simulation.phase).toBe('countdown');
    step(simulation, 3.25);
    expect(simulation.phase).toBe('fighting');
    expect(simulation.timeLeft).toBeLessThan(GAME_CONFIG.roundDuration);
  });

  it('uses character-specific maximum health', () => {
    const simulation = new CombatSimulation();
    simulation.startMatch();
    expect(simulation.fighters[0].health).toBe(getCharacter('azure').health);
    expect(simulation.fighters[1].health).toBe(getCharacter('ember').health);
  });

  it('lands a light attack once inside the active hit window', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 0, z: 1.6 };
    simulation.fighters[1].position = { x: 0, z: 0 };
    simulation.fighters[0].facing = 0;
    const inputs = noInput();
    inputs[0].light = true;
    step(simulation, 0.25, inputs);
    expect(simulation.fighters[1].health).toBe(GAME_CONFIG.maxHealth - GAME_CONFIG.lightDamage);
    expect(simulation.fighters[0].stats.hits).toBe(1);
  });

  it('does not hit a target outside the attack arc', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 0, z: -1.6 };
    simulation.fighters[1].position = { x: 0, z: 0 };
    simulation.fighters[0].state = 'light';
    simulation.fighters[0].stateTime = 0;
    simulation.fighters[0].hitRegistered = false;
    simulation.fighters[0].facing = Math.PI;
    step(simulation, 0.25);
    expect(simulation.fighters[1].health).toBe(GAME_CONFIG.maxHealth);
    expect(simulation.fighters[0].stats.hits).toBe(0);
  });

  it('reduces heavy-attack damage while guarding and drains guard energy', () => {
    const simulation = fightingSimulation();
    simulation.fighters[1].state = 'guard';
    simulation.applyDamage(0, 1, 'heavy');
    expect(simulation.fighters[1].health).toBe(95);
    expect(simulation.fighters[1].energy).toBe(GAME_CONFIG.maxEnergy - GAME_CONFIG.guardEnergyPerHit);
    expect(simulation.fighters[1].stats.blocks).toBe(1);
  });

  it('breaks guard when energy is depleted', () => {
    const simulation = fightingSimulation();
    simulation.fighters[1].state = 'guard';
    simulation.fighters[1].energy = 10;
    simulation.applyDamage(0, 1, 'heavy');
    expect(simulation.fighters[1].energy).toBe(0);
    expect(simulation.fighters[1].state).toBe('hitstun');
    expect(simulation.drainEvents().some((event) => event.type === 'guardBreak')).toBe(true);
  });

  it('grants invulnerability during the dodge active window', () => {
    const simulation = fightingSimulation();
    simulation.fighters[1].state = 'dodge';
    simulation.fighters[1].invulnerable = 0.2;
    simulation.applyDamage(0, 1, 'heavy');
    expect(simulation.fighters[1].health).toBe(GAME_CONFIG.maxHealth);
    expect(simulation.fighters[1].stats.dodges).toBe(1);
  });

  it('spends dodge energy and starts a cooldown', () => {
    const simulation = fightingSimulation();
    const inputs = noInput();
    inputs[0].dodge = true;
    simulation.update(0.05, inputs);
    expect(simulation.fighters[0].state).toBe('dodge');
    expect(simulation.fighters[0].energy).toBe(GAME_CONFIG.maxEnergy - GAME_CONFIG.dodgeEnergy);
    expect(simulation.fighters[0].dodgeCooldown).toBeGreaterThan(0);
  });

  it('keeps fighters inside the UFO arena boundary', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 20, z: 0 };
    const inputs = noInput();
    inputs[0].moveX = 1;
    step(simulation, 0.2, inputs);
    expect(Math.hypot(simulation.fighters[0].position.x, simulation.fighters[0].position.z)).toBeLessThanOrEqual(GAME_CONFIG.arenaRadius + 0.001);
  });

  it('applies weapon damage and emits the weapon identity', () => {
    const setup = baselineSetup();
    setup.players[0].weapon = 'hammer';
    const simulation = fightingSimulation(setup);
    simulation.applyDamage(0, 1, 'light');
    expect(simulation.fighters[1].health).toBe(GAME_CONFIG.maxHealth - getWeapon('hammer').lightDamage);
    expect(simulation.drainEvents().some((event) => event.type === 'hit' && event.weapon === 'hammer')).toBe(true);
  });

  it('uses the faster blade cooldown', () => {
    const setup = baselineSetup();
    setup.players[0].weapon = 'blade';
    const simulation = fightingSimulation(setup);
    const inputs = noInput();
    inputs[0].light = true;
    simulation.update(0.05, inputs);
    expect(simulation.fighters[0].lightCooldown).toBe(getWeapon('blade').lightCooldown);
    expect(getWeapon('blade').lightCooldown).toBeLessThan(getWeapon('pulse').lightCooldown);
  });

  it('preserves selected difficulty, loadouts and round wins between rounds', () => {
    const setup = baselineSetup();
    setup.mode = 'local';
    setup.difficulty = 'ace';
    setup.scene = 'reactor';
    setup.players[0] = { character: 'bastion', weapon: 'hammer' };
    setup.players[1] = { character: 'ember', weapon: 'blade' };
    const simulation = fightingSimulation(setup);
    simulation.fighters[1].health = 1;
    simulation.applyDamage(0, 1, 'heavy');
    simulation.update(0.05, noInput());
    expect(simulation.phase).toBe('roundOver');
    step(simulation, 3.25);
    step(simulation, 3.2);
    expect(simulation.phase).toBe('fighting');
    expect(simulation.fighters[0].character).toBe('bastion');
    expect(simulation.fighters[0].weapon).toBe('hammer');
    expect(simulation.fighters[1].character).toBe('ember');
    expect(simulation.fighters[1].weapon).toBe('blade');
    expect(simulation.fighters[0].wins).toBe(1);
    expect(simulation.currentSetup).toEqual(setup);
  });

  it('awards a round to the fighter with more health when time expires', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].health = 60;
    simulation.fighters[1].health = 45;
    simulation.timeLeft = 0.01;
    simulation.update(0.05, noInput());
    expect(simulation.phase).toBe('roundOver');
    expect(simulation.fighters[0].wins).toBe(1);
    expect(simulation.drainEvents().some((event) => event.type === 'roundEnd' && event.winner === 0)).toBe(true);
  });

  it('ends the match after one fighter wins two rounds', () => {
    const simulation = fightingSimulation();
    for (let round = 0; round < 2; round += 1) {
      simulation.fighters[1].health = 1;
      simulation.applyDamage(0, 1, 'light');
      simulation.update(0.05, noInput());
      expect(simulation.fighters[1].state).toBe('ko');
      if (round === 0) {
        expect(simulation.phase).toBe('roundOver');
        step(simulation, 3.3);
        step(simulation, 3.2);
        expect(simulation.phase).toBe('fighting');
      }
    }
    expect(simulation.phase).toBe('matchOver');
    expect(simulation.fighters[0].wins).toBe(2);
    expect(simulation.drainEvents().some((event) => event.type === 'matchEnd' && event.winner === 0)).toBe(true);
  });
});
