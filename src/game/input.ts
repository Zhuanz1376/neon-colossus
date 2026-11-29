import { emptyInput } from './combat';
import type { FighterInput } from './types';

export interface InputActions {
  pause: () => void;
  restart: () => void;
  mute: () => void;
  fullscreen: () => void;
  help: () => void;
}

export type TouchAction = 'light' | 'heavy' | 'guard' | 'dodge';

const CONTROL_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyJ', 'KeyK', 'KeyL', 'KeyU',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Digit1', 'Digit2', 'Digit3', 'Digit4',
  'KeyP', 'KeyR', 'KeyM', 'KeyF', 'KeyH', 'Escape',
]);

export class InputManager {
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly virtualHeld: [Set<TouchAction>, Set<TouchAction>] = [new Set(), new Set()];
  private readonly virtualPressed: [Set<TouchAction>, Set<TouchAction>] = [new Set(), new Set()];
  private readonly virtualMove: [{ x: number; z: number }, { x: number; z: number }] = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];

  constructor(private readonly actions: InputActions) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (CONTROL_CODES.has(event.code)) event.preventDefault();
    if (!event.repeat) this.pressed.add(event.code);
    this.held.add(event.code);

    if (event.repeat) return;
    if (event.code === 'KeyP' || event.code === 'Escape') this.actions.pause();
    if (event.code === 'KeyR') this.actions.restart();
    if (event.code === 'KeyM') this.actions.mute();
    if (event.code === 'KeyF') this.actions.fullscreen();
    if (event.code === 'KeyH') this.actions.help();
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  clear = (): void => {
    this.held.clear();
    this.pressed.clear();
    for (const player of [0, 1] as const) {
      this.virtualHeld[player].clear();
      this.virtualPressed[player].clear();
      this.virtualMove[player].x = 0;
      this.virtualMove[player].z = 0;
    }
  };

  setVirtualMove(player: 0 | 1, x: number, z: number): void {
    const length = Math.hypot(x, z);
    const scale = length > 1 ? 1 / length : 1;
    this.virtualMove[player].x = x * scale;
    this.virtualMove[player].z = z * scale;
  }

  setVirtualHeld(player: 0 | 1, action: TouchAction, held: boolean): void {
    if (held) this.virtualHeld[player].add(action);
    else this.virtualHeld[player].delete(action);
  }

  pressVirtual(player: 0 | 1, action: TouchAction): void {
    if (action === 'guard') this.virtualHeld[player].add(action);
    else this.virtualPressed[player].add(action);
  }

  releaseVirtual(player: 0 | 1, action: TouchAction): void {
    this.virtualHeld[player].delete(action);
    this.virtualPressed[player].delete(action);
  }

  read(): [FighterInput, FighterInput] {
    const p1 = emptyInput();
    p1.moveX = Number(this.held.has('KeyD')) - Number(this.held.has('KeyA')) + this.virtualMove[0].x;
    p1.moveZ = Number(this.held.has('KeyS')) - Number(this.held.has('KeyW')) + this.virtualMove[0].z;
    p1.light = this.pressed.has('KeyJ') || this.virtualPressed[0].has('light');
    p1.heavy = this.pressed.has('KeyK') || this.virtualPressed[0].has('heavy');
    p1.guard = this.held.has('KeyL') || this.virtualHeld[0].has('guard');
    p1.dodge = this.pressed.has('KeyU') || this.virtualPressed[0].has('dodge');

    const p2 = emptyInput();
    p2.moveX = Number(this.held.has('ArrowRight')) - Number(this.held.has('ArrowLeft')) + this.virtualMove[1].x;
    p2.moveZ = Number(this.held.has('ArrowDown')) - Number(this.held.has('ArrowUp')) + this.virtualMove[1].z;
    p2.light = this.pressed.has('Digit1') || this.virtualPressed[1].has('light');
    p2.heavy = this.pressed.has('Digit2') || this.virtualPressed[1].has('heavy');
    p2.guard = this.held.has('Digit3') || this.virtualHeld[1].has('guard');
    p2.dodge = this.pressed.has('Digit4') || this.virtualPressed[1].has('dodge');

    this.pressed.clear();
    for (const player of [0, 1] as const) this.virtualPressed[player].clear();
    return [p1, p2];
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
  }
}
