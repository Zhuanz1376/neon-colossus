import { describe, expect, it } from 'vitest';
import { AiController } from '../src/game/ai';
import { CombatSimulation, emptyInput } from '../src/game/combat';

const fightingSimulation = (): CombatSimulation => {
  const simulation = new CombatSimulation();
  simulation.startMatch();
  for (let index = 0; index < 65; index += 1) simulation.update(0.05, [emptyInput(), emptyInput()]);
  return simulation;
};

describe('AI controller', () => {
  it('moves toward a distant opponent', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 0, z: 0 };
    simulation.fighters[1].position = { x: 0, z: -5 };
    const input = new AiController().update(simulation.fighters[1], simulation.fighters[0], 0.05, 0);
    expect(input.moveZ).toBeGreaterThan(0);
  });

  it('retreats when the opponent is too close', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 0, z: 0 };
    simulation.fighters[1].position = { x: 0, z: -1 };
    const input = new AiController().update(simulation.fighters[1], simulation.fighters[0], 0.05, 0);
    expect(input.moveZ).toBeLessThan(0);
  });

  it('attacks when inside weapon range', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 0, z: 0 };
    simulation.fighters[1].position = { x: 0, z: -2.4 };
    const input = new AiController().update(simulation.fighters[1], simulation.fighters[0], 0.05, 0);
    expect(input.light || input.heavy).toBe(true);
  });

  it('guards against a nearby heavy attack', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 0, z: 0 };
    simulation.fighters[0].state = 'heavy';
    simulation.fighters[0].stateTime = 0.3;
    simulation.fighters[1].position = { x: 0, z: -2 };
    const input = new AiController().update(simulation.fighters[1], simulation.fighters[0], 0.05, 0);
    expect(input.guard).toBe(true);
    expect(input.dodge).toBe(false);
  });

  it('can dodge an incoming attack when the timing roll succeeds', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 0, z: 0 };
    simulation.fighters[0].state = 'heavy';
    simulation.fighters[0].stateTime = 0.3;
    simulation.fighters[1].position = { x: 0, z: -2 };
    const input = new AiController().update(simulation.fighters[1], simulation.fighters[0], 0.05, 0.2);
    expect(input.dodge).toBe(true);
  });

  it('makes higher difficulties react faster and defend more aggressively', () => {
    const simulation = fightingSimulation();
    simulation.fighters[0].position = { x: 0, z: 0 };
    simulation.fighters[0].state = 'heavy';
    simulation.fighters[0].stateTime = 0.08;
    simulation.fighters[1].position = { x: 0, z: -2 };
    const rookie = new AiController('rookie').update(simulation.fighters[1], simulation.fighters[0], 0.05, 0.2);
    const ace = new AiController('ace').update(simulation.fighters[1], simulation.fighters[0], 0.05, 0.2);
    expect(rookie.dodge || rookie.guard).toBe(false);
    expect(ace.dodge || ace.guard).toBe(true);
  });
});
