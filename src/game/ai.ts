import { emptyInput } from './combat';
import { getAiDifficulty, getWeapon } from './loadout';
import type { AiDifficulty, Fighter, FighterInput } from './types';

export class AiController {
  private strafeDirection = 1;
  private decisionTimer = 0;
  private readonly profile;

  constructor(difficulty: AiDifficulty = 'veteran') {
    this.profile = getAiDifficulty(difficulty);
  }

  update(fighter: Fighter, opponent: Fighter, dt: number, elapsed: number): FighterInput {
    const input = emptyInput();
    const dx = opponent.position.x - fighter.position.x;
    const dz = opponent.position.z - fighter.position.z;
    const distance = Math.hypot(dx, dz);
    const nx = distance > 0.001 ? dx / distance : 0;
    const nz = distance > 0.001 ? dz / distance : 0;
    const weapon = getWeapon(fighter.weapon);
    const movement = this.profile.movementScale;

    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = this.profile.decisionInterval;
      this.strafeDirection = Math.sin(elapsed * 2.3) >= 0 ? 1 : -1;
    }

    const preferredRange = weapon.lightRange * this.profile.rangeScale;
    if (distance > preferredRange) {
      input.moveX = nx * movement;
      input.moveZ = nz * movement;
    } else if (distance < weapon.lightRange * 0.58) {
      input.moveX = (-nx * 0.65 + nz * this.strafeDirection * 0.35) * movement;
      input.moveZ = (-nz * 0.65 - nx * this.strafeDirection * 0.35) * movement;
    } else {
      input.moveX = nz * this.strafeDirection * this.profile.strafeScale * movement;
      input.moveZ = -nx * this.strafeDirection * this.profile.strafeScale * movement;
    }

    const opponentWeapon = getWeapon(opponent.weapon);
    const incoming = opponent.state === 'light' || opponent.state === 'heavy';
    const reacted = incoming && opponent.stateTime >= this.profile.reactionDelay;
    const threatened = reacted && distance < (opponent.state === 'heavy' ? opponentWeapon.heavyRange : opponentWeapon.lightRange) + 0.8;
    const defenseRoll = (Math.sin(elapsed * 5.1) + 1) * 0.5;

    if (threatened && fighter.dodgeCooldown <= 0 && fighter.energy >= 25 && defenseRoll > this.profile.dodgeThreshold) {
      input.dodge = true;
      input.moveX = -nx;
      input.moveZ = -nz;
      return input;
    }

    if (threatened && distance < 4.4 && fighter.energy > 18 && (defenseRoll > this.profile.guardThreshold || fighter.energy < 25)) {
      input.guard = true;
      return input;
    }

    const heavyOpening = distance <= weapon.heavyRange
      && fighter.heavyCooldown <= 0
      && fighter.energy >= weapon.heavyEnergy
      && Math.sin(elapsed * 1.7) > 1 - this.profile.aggression;
    if (heavyOpening) {
      input.heavy = true;
    } else if (distance <= weapon.lightRange && fighter.lightCooldown <= 0) {
      input.light = true;
    }

    return input;
  }
}
