import { GAME_CONFIG } from './config';
import { cloneSetup, DEFAULT_SETUP, getCharacter, getWeapon } from './loadout';
import { approachAngle, clamp, distance2, isInArc, normalize2 } from './math';
import type { AttackKind, CombatEvent, Fighter, FighterInput, GameSetup, MatchPhase, PlayerId } from './types';

export const emptyInput = (): FighterInput => ({
  moveX: 0,
  moveZ: 0,
  light: false,
  heavy: false,
  guard: false,
  dodge: false,
});

const makeFighter = (id: PlayerId, setup: GameSetup): Fighter => {
  const loadout = setup.players[id];
  const character = getCharacter(loadout.character);
  return {
    id,
    character: loadout.character,
    weapon: loadout.weapon,
    position: { x: 0, z: id === 0 ? 5.2 : -5.2 },
    velocity: { x: 0, z: 0 },
    facing: id === 0 ? Math.PI : 0,
    health: character.health,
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
};

export class CombatSimulation {
  fighters: [Fighter, Fighter] = [makeFighter(0, DEFAULT_SETUP), makeFighter(1, DEFAULT_SETUP)];
  phase: MatchPhase = 'menu';
  round = 1;
  timeLeft: number = GAME_CONFIG.roundDuration;
  countdown = 0;
  roundOverDelay = 0;
  private events: CombatEvent[] = [];
  private lastCountdownValue = 4;
  private setup: GameSetup = cloneSetup(DEFAULT_SETUP);

  get currentSetup(): GameSetup {
    return cloneSetup(this.setup);
  }

  startMatch(setup: GameSetup = this.setup): void {
    this.setup = cloneSetup(setup);
    this.fighters = [makeFighter(0, this.setup), makeFighter(1, this.setup)];
    this.round = 1;
    this.events = [];
    this.beginRound();
  }

  returnToMenu(setup: GameSetup = this.setup): void {
    this.setup = cloneSetup(setup);
    this.fighters = [makeFighter(0, this.setup), makeFighter(1, this.setup)];
    this.phase = 'menu';
    this.round = 1;
    this.timeLeft = GAME_CONFIG.roundDuration;
    this.countdown = 0;
    this.roundOverDelay = 0;
    this.events = [];
  }

  private beginRound(): void {
    const previous = this.fighters;
    this.fighters = [0, 1].map((id) => {
      const fighter = makeFighter(id as PlayerId, this.setup);
      fighter.wins = previous[id].wins;
      fighter.stats = { ...previous[id].stats };
      return fighter;
    }) as [Fighter, Fighter];
    this.phase = 'countdown';
    this.timeLeft = GAME_CONFIG.roundDuration;
    this.countdown = GAME_CONFIG.countdownDuration;
    this.lastCountdownValue = 4;
    this.roundOverDelay = 0;
  }

  update(dt: number, inputs: [FighterInput, FighterInput]): void {
    const step = Math.min(Math.max(dt, 0), 0.05);

    if (this.phase === 'countdown') {
      this.countdown -= step;
      const value = Math.max(0, Math.ceil(this.countdown));
      if (value > 0 && value !== this.lastCountdownValue) {
        this.lastCountdownValue = value;
        this.events.push({ type: 'countdown', value });
      }
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.phase = 'fighting';
        this.events.push({ type: 'roundStart' });
      }
      return;
    }

    if (this.phase === 'roundOver') {
      this.roundOverDelay -= step;
      if (this.roundOverDelay <= 0) {
        this.round += 1;
        this.beginRound();
      }
      return;
    }

    if (this.phase !== 'fighting') return;

    this.timeLeft = Math.max(0, this.timeLeft - step);
    this.updateFighter(this.fighters[0], this.fighters[1], inputs[0], step);
    this.updateFighter(this.fighters[1], this.fighters[0], inputs[1], step);
    this.resolveFighterCollision();

    if (this.fighters[0].health <= 0 || this.fighters[1].health <= 0 || this.timeLeft <= 0) {
      this.finishRound();
    }
  }

  drainEvents(): CombatEvent[] {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  private canAct(fighter: Fighter): boolean {
    return fighter.state === 'idle' || fighter.state === 'run' || fighter.state === 'guard';
  }

  private updateFighter(fighter: Fighter, opponent: Fighter, input: FighterInput, dt: number): void {
    fighter.stateTime += dt;
    fighter.lightCooldown = Math.max(0, fighter.lightCooldown - dt);
    fighter.heavyCooldown = Math.max(0, fighter.heavyCooldown - dt);
    fighter.dodgeCooldown = Math.max(0, fighter.dodgeCooldown - dt);
    fighter.invulnerable = Math.max(0, fighter.invulnerable - dt);
    fighter.flash = Math.max(0, fighter.flash - dt);

    if (fighter.state === 'ko') {
      this.integrateWithFriction(fighter, dt, 7);
      return;
    }

    if (fighter.state === 'dodge') {
      this.integrateWithFriction(fighter, dt, 2.6);
      if (fighter.stateTime >= GAME_CONFIG.dodgeDuration) this.setState(fighter, 'idle');
      return;
    }

    if (fighter.state === 'light' || fighter.state === 'heavy') {
      this.integrateWithFriction(fighter, dt, 8);
      const kind = fighter.state;
      const weapon = getWeapon(fighter.weapon);
      const activeStart = kind === 'light' ? weapon.lightActiveStart : weapon.heavyActiveStart;
      const activeEnd = kind === 'light' ? weapon.lightActiveEnd : weapon.heavyActiveEnd;
      if (!fighter.strikeRegistered && fighter.stateTime >= activeStart) {
        fighter.strikeRegistered = true;
        this.events.push({ type: 'strike', player: fighter.id, kind, weapon: weapon.id, position: { ...fighter.position }, facing: fighter.facing });
      }
      if (!fighter.hitRegistered && fighter.stateTime >= activeStart && fighter.stateTime <= activeEnd) {
        const range = kind === 'light' ? weapon.lightRange : weapon.heavyRange;
        const arc = kind === 'light' ? weapon.lightArc : weapon.heavyArc;
        if (isInArc(fighter.position, fighter.facing, opponent.position, range, arc)) {
          fighter.hitRegistered = true;
          this.applyDamage(fighter.id, opponent.id, kind);
        }
      }
      const duration = kind === 'light' ? weapon.lightDuration : weapon.heavyDuration;
      if (fighter.stateTime >= duration) this.setState(fighter, 'idle');
      return;
    }

    if (fighter.state === 'hitstun') {
      this.integrateWithFriction(fighter, dt, 8);
      if (fighter.stateTime >= GAME_CONFIG.hitstunDuration) this.setState(fighter, 'idle');
      return;
    }

    const move = normalize2(input.moveX, input.moveZ);
    const targetAngle = Math.atan2(opponent.position.x - fighter.position.x, opponent.position.z - fighter.position.z);

    if (input.dodge && this.canAct(fighter) && fighter.dodgeCooldown <= 0 && fighter.energy >= GAME_CONFIG.dodgeEnergy) {
      const direction = move.x !== 0 || move.z !== 0
        ? move
        : normalize2(fighter.position.x - opponent.position.x, fighter.position.z - opponent.position.z);
      fighter.energy -= GAME_CONFIG.dodgeEnergy;
      fighter.dodgeCooldown = GAME_CONFIG.dodgeCooldown;
      fighter.invulnerable = GAME_CONFIG.dodgeInvulnerable;
      fighter.facing = Math.atan2(direction.x, direction.z);
      const speed = GAME_CONFIG.dodgeDistance / GAME_CONFIG.dodgeDuration;
      fighter.velocity = { x: direction.x * speed, z: direction.z * speed };
      this.setState(fighter, 'dodge');
      this.events.push({ type: 'dodge', player: fighter.id, position: { ...fighter.position }, facing: fighter.facing });
      return;
    }

    const character = getCharacter(fighter.character);
    const weapon = getWeapon(fighter.weapon);

    if (input.heavy && this.canAct(fighter) && fighter.heavyCooldown <= 0 && fighter.energy >= weapon.heavyEnergy) {
      this.startAttack(fighter, opponent, 'heavy');
      return;
    }

    if (input.light && this.canAct(fighter) && fighter.lightCooldown <= 0) {
      this.startAttack(fighter, opponent, 'light');
      return;
    }

    if (input.guard) {
      fighter.state = 'guard';
      fighter.stateTime = 0;
      fighter.facing = approachAngle(fighter.facing, targetAngle, dt * 10);
      const speed = character.moveSpeed * (GAME_CONFIG.guardMoveSpeed / GAME_CONFIG.moveSpeed);
      this.moveToward(fighter, move.x * speed, move.z * speed, dt);
      return;
    }

    fighter.energy = Math.min(GAME_CONFIG.maxEnergy, fighter.energy + GAME_CONFIG.energyRegen * dt);
    const moving = move.x !== 0 || move.z !== 0;
    fighter.state = moving ? 'run' : 'idle';
    fighter.stateTime = moving ? fighter.stateTime : 0;
    if (moving) {
      fighter.facing = approachAngle(fighter.facing, Math.atan2(move.x, move.z), dt * 12);
    }
    this.moveToward(fighter, move.x * character.moveSpeed, move.z * character.moveSpeed, dt);
  }

  private startAttack(fighter: Fighter, opponent: Fighter, kind: AttackKind): void {
    const weapon = getWeapon(fighter.weapon);
    fighter.facing = Math.atan2(opponent.position.x - fighter.position.x, opponent.position.z - fighter.position.z);
    fighter.hitRegistered = false;
    fighter.strikeRegistered = false;
    fighter.stateTime = 0;
    fighter.state = kind;
    if (kind === 'light') {
      fighter.lightCooldown = weapon.lightCooldown;
      fighter.velocity = { x: Math.sin(fighter.facing) * 2.4, z: Math.cos(fighter.facing) * 2.4 };
    } else {
      fighter.heavyCooldown = weapon.heavyCooldown;
      fighter.energy -= weapon.heavyEnergy;
      fighter.velocity = { x: Math.sin(fighter.facing) * 4.2, z: Math.cos(fighter.facing) * 4.2 };
    }
    this.events.push({ type: 'attack', player: fighter.id, kind, weapon: weapon.id, position: { ...fighter.position }, facing: fighter.facing });
  }

  applyDamage(attackerId: PlayerId, targetId: PlayerId, kind: AttackKind): void {
    const attacker = this.fighters[attackerId];
    const target = this.fighters[targetId];
    if (target.state === 'ko') return;

    if (target.invulnerable > 0) {
      target.stats.dodges += 1;
      this.events.push({ type: 'dodged', player: target.id, target: attacker.id, position: { ...target.position } });
      return;
    }

    const weapon = getWeapon(attacker.weapon);
    const character = getCharacter(target.character);
    const baseDamage = (kind === 'light' ? weapon.lightDamage : weapon.heavyDamage) * character.damageTaken;
    const blocked = target.state === 'guard';
    const damage = blocked
      ? Math.max(1, Math.round(baseDamage * GAME_CONFIG.guardMultiplier))
      : Math.round(baseDamage);
    target.health = Math.max(0, target.health - damage);
    target.flash = 0.14;
    attacker.stats.damage += damage;

    const push = normalize2(target.position.x - attacker.position.x, target.position.z - attacker.position.z);
    const force = kind === 'light' ? weapon.lightKnockback : weapon.heavyKnockback;
    target.velocity.x += push.x * force;
    target.velocity.z += push.z * force;

    if (blocked) {
      target.stats.blocks += 1;
      target.energy = Math.max(0, target.energy - GAME_CONFIG.guardEnergyPerHit);
      if (target.energy <= 0) {
        this.setState(target, 'hitstun');
        this.events.push({ type: 'guardBreak', player: target.id, target: attacker.id, position: { ...target.position } });
      } else {
        this.events.push({ type: 'blocked', player: target.id, target: attacker.id, position: { ...target.position } });
      }
    } else {
      attacker.stats.hits += 1;
      this.setState(target, 'hitstun');
      this.events.push({ type: 'hit', player: attacker.id, target: target.id, kind, weapon: weapon.id, damage, position: { ...target.position } });
    }

    if (target.health <= 0) {
      this.setState(target, 'ko');
      this.events.push({ type: 'ko', player: attacker.id, target: target.id, position: { ...target.position } });
    }
  }

  private moveToward(fighter: Fighter, targetX: number, targetZ: number, dt: number): void {
    const smoothing = 1 - Math.exp(-14 * dt);
    fighter.velocity.x += (targetX - fighter.velocity.x) * smoothing;
    fighter.velocity.z += (targetZ - fighter.velocity.z) * smoothing;
    fighter.position.x += fighter.velocity.x * dt;
    fighter.position.z += fighter.velocity.z * dt;
    this.clampToArena(fighter);
  }

  private integrateWithFriction(fighter: Fighter, dt: number, friction: number): void {
    fighter.position.x += fighter.velocity.x * dt;
    fighter.position.z += fighter.velocity.z * dt;
    const damping = Math.exp(-friction * dt);
    fighter.velocity.x *= damping;
    fighter.velocity.z *= damping;
    this.clampToArena(fighter);
  }

  private clampToArena(fighter: Fighter): void {
    const radius = Math.hypot(fighter.position.x, fighter.position.z);
    const maxRadius = GAME_CONFIG.arenaRadius;
    if (radius > maxRadius) {
      fighter.position.x = (fighter.position.x / radius) * maxRadius;
      fighter.position.z = (fighter.position.z / radius) * maxRadius;
      fighter.velocity.x *= 0.25;
      fighter.velocity.z *= 0.25;
    }
  }

  private resolveFighterCollision(): void {
    const [a, b] = this.fighters;
    if (a.state === 'ko' || b.state === 'ko') return;
    const dx = b.position.x - a.position.x;
    const dz = b.position.z - a.position.z;
    const distance = Math.hypot(dx, dz);
    const minDistance = GAME_CONFIG.fighterRadius * 2;
    if (distance > 0.0001 && distance < minDistance) {
      const overlap = (minDistance - distance) / 2;
      const nx = dx / distance;
      const nz = dz / distance;
      a.position.x -= nx * overlap;
      a.position.z -= nz * overlap;
      b.position.x += nx * overlap;
      b.position.z += nz * overlap;
      this.clampToArena(a);
      this.clampToArena(b);
    }
  }

  private setState(fighter: Fighter, state: Fighter['state']): void {
    fighter.state = state;
    fighter.stateTime = 0;
  }

  private finishRound(): void {
    const [a, b] = this.fighters;
    let winner: PlayerId | null = null;
    if (a.health !== b.health) winner = a.health > b.health ? 0 : 1;
    if (winner !== null) this.fighters[winner].wins += 1;
    this.phase = 'roundOver';
    this.roundOverDelay = GAME_CONFIG.roundOverDelay;
    this.events.push({ type: 'roundEnd', winner, reason: a.health <= 0 || b.health <= 0 ? 'ko' : 'time' });
    if (winner !== null && this.fighters[winner].wins >= GAME_CONFIG.winsRequired) {
      this.phase = 'matchOver';
      this.events.push({ type: 'matchEnd', winner });
    }
  }
}

export const fightersDistance = (a: Fighter, b: Fighter): number => distance2(a.position, b.position);
export const healthPercent = (fighter: Fighter): number => clamp((fighter.health / getCharacter(fighter.character).health) * 100, 0, 100);
export const energyPercent = (fighter: Fighter): number => clamp((fighter.energy / GAME_CONFIG.maxEnergy) * 100, 0, 100);
