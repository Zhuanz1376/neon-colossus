import type { GameEngine } from '../game/engine';
import type { TouchAction } from '../game/input';

const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing touch control: ${id}`);
  return found as T;
};

export class TouchControls {
  private readonly stick = element('touch-stick');
  private readonly knob = element('touch-stick-knob');
  private readonly buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-touch-action]')];
  private readonly bodyObserver = new MutationObserver(() => {
    if (!document.body.classList.contains('combat-active') || document.body.classList.contains('combat-paused')) {
      this.releaseAll();
    }
  });
  private stickPointer: number | null = null;

  constructor(private readonly engine: GameEngine) {
    this.stick.addEventListener('pointerdown', this.onStickDown);
    this.stick.addEventListener('pointermove', this.onStickMove);
    this.stick.addEventListener('pointerup', this.onStickEnd);
    this.stick.addEventListener('pointercancel', this.onStickEnd);
    this.stick.addEventListener('lostpointercapture', this.onStickEnd);
    this.stick.addEventListener('contextmenu', this.preventContextMenu);

    for (const button of this.buttons) {
      button.addEventListener('pointerdown', this.onActionDown);
      button.addEventListener('pointerup', this.onActionEnd);
      button.addEventListener('pointercancel', this.onActionEnd);
      button.addEventListener('lostpointercapture', this.onActionEnd);
      button.addEventListener('contextmenu', this.preventContextMenu);
    }
    window.addEventListener('blur', this.releaseAll);
    this.bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  private preventContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private onStickDown = (event: PointerEvent): void => {
    event.preventDefault();
    this.stickPointer = event.pointerId;
    this.stick.setPointerCapture(event.pointerId);
    this.stick.classList.add('is-active');
    this.updateStick(event);
  };

  private onStickMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.stickPointer) return;
    event.preventDefault();
    this.updateStick(event);
  };

  private onStickEnd = (event: PointerEvent): void => {
    if (event.pointerId !== this.stickPointer) return;
    this.stickPointer = null;
    this.stick.classList.remove('is-active');
    this.knob.style.transform = 'translate(0px, 0px)';
    this.engine.setTouchMove(0, 0);
  };

  private updateStick(event: PointerEvent): void {
    const rect = this.stick.getBoundingClientRect();
    const radius = rect.width * 0.32;
    let x = event.clientX - rect.left - rect.width / 2;
    let y = event.clientY - rect.top - rect.height / 2;
    const length = Math.hypot(x, y);
    if (length > radius) {
      x = x / length * radius;
      y = y / length * radius;
    }
    this.knob.style.transform = `translate(${x}px, ${y}px)`;
    this.engine.setTouchMove(x / radius, y / radius);
  }

  private onActionDown = (event: PointerEvent): void => {
    event.preventDefault();
    const action = event.currentTarget as HTMLButtonElement;
    const kind = action.dataset.touchAction as TouchAction;
    action.setPointerCapture(event.pointerId);
    action.classList.add('is-active');
    if (kind === 'guard') this.engine.setTouchHeld('guard', true);
    else this.engine.pressTouch(kind);
  };

  private onActionEnd = (event: PointerEvent): void => {
    const action = event.currentTarget as HTMLButtonElement;
    const kind = action.dataset.touchAction as TouchAction;
    action.classList.remove('is-active');
    if (kind === 'guard') this.engine.setTouchHeld('guard', false);
  };

  private releaseAll = (): void => {
    this.stickPointer = null;
    this.stick.classList.remove('is-active');
    this.knob.style.transform = 'translate(0px, 0px)';
    this.engine.setTouchMove(0, 0);
    for (const button of this.buttons) {
      button.classList.remove('is-active');
      const kind = button.dataset.touchAction as TouchAction;
      if (kind === 'guard') this.engine.setTouchHeld('guard', false);
      else this.engine.releaseTouch(kind);
    }
  };

  dispose(): void {
    window.removeEventListener('blur', this.releaseAll);
    this.bodyObserver.disconnect();
  }
}
