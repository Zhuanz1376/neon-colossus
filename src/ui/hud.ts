import { energyPercent, healthPercent, type CombatSimulation } from '../game/combat';
import { getAiDifficulty, getCharacter, getScene, getWeapon } from '../game/loadout';
import type { FighterState, GameSetup, PlayerId } from '../game/types';
import { refreshIcons } from './icons';

const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing interface element: ${id}`);
  return found as T;
};

const STATE_LABELS: Record<FighterState, string> = {
  idle: 'CORE ONLINE',
  run: 'BOOST ACTIVE',
  light: 'LIGHT STRIKE',
  heavy: 'HEAVY STRIKE',
  guard: 'GUARD FIELD',
  dodge: 'EVASIVE',
  hitstun: 'ARMOR HIT',
  ko: 'CORE OFFLINE',
};

export class HUD {
  private readonly p1Health = element('p1-health');
  private readonly p2Health = element('p2-health');
  private readonly p1Energy = element('p1-energy');
  private readonly p2Energy = element('p2-energy');
  private readonly p1HealthText = element('p1-health-text');
  private readonly p2HealthText = element('p2-health-text');
  private readonly p1State = element('p1-state');
  private readonly p2State = element('p2-state');
  private readonly p1Wins = element('p1-wins');
  private readonly p2Wins = element('p2-wins');
  private readonly timer = element('timer');
  private readonly roundLabel = element('round-label');
  private readonly announcement = element('announcement');
  private readonly startScreen = element('start-screen');
  private readonly pauseScreen = element('pause-screen');
  private readonly resultScreen = element('result-screen');
  private readonly helpScreen = element('help-screen');
  private readonly p1Label = element('p1-label');
  private readonly p2Label = element('p2-label');
  private readonly p1Name = element('p1-name');
  private readonly p2Name = element('p2-name');
  private readonly p1Weapon = element('p1-weapon');
  private readonly p2Weapon = element('p2-weapon');
  private readonly arenaTag = element('arena-tag');
  private readonly p2Controls = element('p2-controls');
  private readonly p2ControlTitle = element('p2-control-title');
  private readonly p2ControlKeys = element('p2-control-keys');
  private readonly p2ControlHint = element('p2-control-hint');
  private readonly p1DamageLabel = element('p1-damage-label');
  private readonly p2DamageLabel = element('p2-damage-label');
  private readonly pauseButton = element<HTMLButtonElement>('pause-button');
  private readonly soundButton = element<HTMLButtonElement>('sound-button');
  private readonly fullscreenButton = element<HTMLButtonElement>('fullscreen-button');
  private readonly damageOverlay = element('damage-flash');
  private announcementTimeout = 0;
  private damageTimeout = 0;
  private lastWins: [number, number] = [-1, -1];
  private setupKey = '';
  private setup: GameSetup | null = null;
  helpOpen = false;

  constructor() {
    this.startScreen.classList.add('screen-layer--visible');
  }

  update(simulation: CombatSimulation): void {
    const setup = simulation.currentSetup;
    const setupKey = `${setup.mode}:${setup.difficulty}:${setup.players[0].character}:${setup.players[0].weapon}:${setup.players[1].character}:${setup.players[1].weapon}:${setup.scene}`;
    if (setupKey !== this.setupKey) this.applySetup(setup);
    const [p1, p2] = simulation.fighters;
    const p1MaxHealth = getCharacter(p1.character).health;
    const p2MaxHealth = getCharacter(p2.character).health;
    this.p1Health.style.width = `${healthPercent(p1)}%`;
    this.p2Health.style.width = `${healthPercent(p2)}%`;
    this.p1Energy.style.width = `${energyPercent(p1)}%`;
    this.p2Energy.style.width = `${energyPercent(p2)}%`;
    this.p1HealthText.textContent = String(Math.ceil(p1.health));
    this.p2HealthText.textContent = String(Math.ceil(p2.health));
    this.p1State.textContent = STATE_LABELS[p1.state];
    this.p2State.textContent = STATE_LABELS[p2.state];
    this.p1State.classList.toggle('state-danger', p1.health <= p1MaxHealth * 0.25 || p1.state === 'ko');
    this.p2State.classList.toggle('state-danger', p2.health <= p2MaxHealth * 0.25 || p2.state === 'ko');
    this.p1Health.parentElement?.classList.toggle('health-critical', p1.health <= p1MaxHealth * 0.25);
    this.p2Health.parentElement?.classList.toggle('health-critical', p2.health <= p2MaxHealth * 0.25);
    this.timer.textContent = String(Math.ceil(simulation.timeLeft)).padStart(2, '0');
    this.timer.classList.toggle('clock-critical', simulation.timeLeft <= 15 && simulation.phase === 'fighting');
    this.roundLabel.textContent = `ROUND ${String(simulation.round).padStart(2, '0')}`;

    if (p1.wins !== this.lastWins[0]) this.renderPips(this.p1Wins, p1.wins, 0);
    if (p2.wins !== this.lastWins[1]) this.renderPips(this.p2Wins, p2.wins, 1);
  }

  private applySetup(setup: GameSetup): void {
    this.setup = setup;
    const [p1Loadout, p2Loadout] = setup.players;
    const p1 = getCharacter(p1Loadout.character);
    const p2 = getCharacter(p2Loadout.character);
    const scene = getScene(setup.scene);
    this.setupKey = `${setup.mode}:${p1Loadout.character}:${p1Loadout.weapon}:${p2Loadout.character}:${p2Loadout.weapon}:${setup.scene}`;
    this.p1Label.textContent = `P1 / ${p1.callsign}`;
    this.p2Label.textContent = `${setup.mode === 'ai' ? 'AI' : 'P2'} / ${p2.callsign}`;
    this.p1Name.textContent = p1.name;
    this.p2Name.textContent = p2.name;
    this.p1Weapon.textContent = getWeapon(p1Loadout.weapon).name;
    this.p2Weapon.textContent = getWeapon(p2Loadout.weapon).name;
    this.arenaTag.textContent = `${scene.sector} · ${scene.name}`;
    this.p2Controls.classList.toggle('control-group--ai', setup.mode === 'ai');
    this.p2ControlTitle.textContent = setup.mode === 'ai' ? 'AI' : 'P2';
    this.p2ControlKeys.hidden = setup.mode === 'ai';
    this.p2ControlHint.hidden = setup.mode !== 'ai';
    this.p2ControlHint.textContent = setup.mode === 'ai' ? `${getAiDifficulty(setup.difficulty).name}难度 · 智能驾驶员已接管` : '';
    this.p1DamageLabel.textContent = `${setup.mode === 'ai' ? 'P1' : 'P1'} 伤害`;
    this.p2DamageLabel.textContent = `${setup.mode === 'ai' ? 'AI' : 'P2'} 伤害`;
    this.lastWins = [-1, -1];
  }

  private renderPips(container: HTMLElement, wins: number, player: PlayerId): void {
    container.replaceChildren();
    for (let index = 0; index < 2; index += 1) {
      const pip = document.createElement('span');
      pip.className = `round-pip round-pip--p${player + 1}${index < wins ? ' active' : ''}`;
      container.append(pip);
    }
    this.lastWins[player] = wins;
  }

  showMenu(): void {
    this.startScreen.classList.add('screen-layer--visible');
    this.startScreen.setAttribute('aria-hidden', 'false');
    this.setPauseAvailable(false);
  }

  hideMenu(): void {
    this.startScreen.classList.remove('screen-layer--visible');
    this.startScreen.setAttribute('aria-hidden', 'true');
    this.pauseButton.disabled = false;
  }

  setPaused(paused: boolean): void {
    this.pauseScreen.classList.toggle('screen-layer--visible', paused);
    this.pauseScreen.setAttribute('aria-hidden', String(!paused));
    this.pauseButton.innerHTML = paused ? '<i data-lucide="play"></i>' : '<i data-lucide="pause"></i>';
    this.pauseButton.setAttribute('aria-label', paused ? '继续游戏' : '暂停游戏');
    refreshIcons();
  }

  setPauseAvailable(available: boolean): void {
    this.pauseButton.disabled = !available;
  }

  showHelp(open: boolean): void {
    this.helpOpen = open;
    this.helpScreen.classList.toggle('screen-layer--visible', open);
    this.helpScreen.setAttribute('aria-hidden', String(!open));
  }

  setSoundMuted(muted: boolean): void {
    this.soundButton.innerHTML = muted ? '<i data-lucide="volume-x"></i>' : '<i data-lucide="volume-2"></i>';
    this.soundButton.setAttribute('aria-label', muted ? '开启音效' : '关闭音效');
    refreshIcons();
  }

  setFullscreen(active: boolean): void {
    this.fullscreenButton.innerHTML = active ? '<i data-lucide="minimize"></i>' : '<i data-lucide="maximize"></i>';
    this.fullscreenButton.setAttribute('aria-label', active ? '退出全屏' : '进入全屏');
    refreshIcons();
  }

  announce(text: string, tone: 'cyan' | 'orange' | 'yellow' = 'cyan', duration = 1500): void {
    window.clearTimeout(this.announcementTimeout);
    this.announcement.textContent = text;
    this.announcement.className = `announcement announcement--${tone} show`;
    this.announcementTimeout = window.setTimeout(() => {
      this.announcement.classList.remove('show');
    }, duration);
  }

  countdown(value: number): void {
    this.announce(String(value), 'yellow', 700);
    this.announcement.classList.add('announcement--countdown');
  }

  roundStart(): void {
    this.announce('FIGHT', 'yellow', 1000);
    this.announcement.classList.add('announcement--fight');
  }

  roundEnd(winner: PlayerId | null, reason: 'ko' | 'time'): void {
    const winnerName = winner === null ? '' : getCharacter(this.setup?.players[winner].character ?? 'azure').name;
    const baseText = winner === null ? 'ROUND DRAW' : `${winnerName} · 回合胜利`;
    const text = reason === 'time' && winner !== null ? `${baseText} · 时间到` : baseText;
    this.announce(text, winner === 0 ? 'cyan' : winner === 1 ? 'orange' : 'yellow', 2800);
  }

  damageFlash(player: PlayerId): void {
    window.clearTimeout(this.damageTimeout);
    this.damageOverlay.className = `damage-flash damage-flash--p${player + 1} active`;
    this.damageTimeout = window.setTimeout(() => {
      this.damageOverlay.classList.remove('active');
    }, 180);
  }

  showResult(simulation: CombatSimulation, winner: PlayerId): void {
    const winnerName = getCharacter(this.setup?.players[winner].character ?? 'azure').name;
    element('result-title').textContent = `${winnerName}获胜`;
    element('result-title').className = winner === 0 ? 'result-cyan' : 'result-orange';
    element('result-subtitle').textContent = '战斗记录已封存。重新校准，再次出击。';
    element('p1-damage').textContent = String(simulation.fighters[0].stats.damage);
    element('p2-damage').textContent = String(simulation.fighters[1].stats.damage);
    element('result-score').textContent = `${simulation.fighters[0].wins} : ${simulation.fighters[1].wins}`;
    this.resultScreen.classList.add('screen-layer--visible');
    this.resultScreen.setAttribute('aria-hidden', 'false');
    this.setPauseAvailable(false);
  }

  hideResult(): void {
    this.resultScreen.classList.remove('screen-layer--visible');
    this.resultScreen.setAttribute('aria-hidden', 'true');
    this.setPauseAvailable(true);
  }
}
