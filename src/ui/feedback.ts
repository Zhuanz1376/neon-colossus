import type { GameEngine } from '../game/engine';

export class UiFeedback {
  private readonly pressed = new Set<HTMLButtonElement>();

  constructor(private readonly engine: GameEngine) {
    document.addEventListener('pointerdown', this.onPointerDown);
    document.addEventListener('pointerup', this.onPointerUp);
    document.addEventListener('pointercancel', this.onPointerUp);
    document.addEventListener('click', this.onClick);
  }

  private onPointerDown = (event: PointerEvent): void => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    this.pressed.add(button);
    button.classList.add('is-pressed');
    const rect = button.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'button-ripple';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.left = `${event.clientX - rect.left}px`;
    ripple.style.top = `${event.clientY - rect.top}px`;
    button.append(ripple);
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
  };

  private onPointerUp = (): void => {
    for (const button of this.pressed) button.classList.remove('is-pressed');
    this.pressed.clear();
  };

  private onClick = (event: MouseEvent): void => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    const kind = button.dataset.uiSound === 'confirm' ? 'confirm' : button.dataset.uiSound === 'back' ? 'back' : 'select';
    this.engine.playUiSound(kind);
    button.classList.remove('is-activated');
    void button.offsetWidth;
    button.classList.add('is-activated');
    window.setTimeout(() => button.classList.remove('is-activated'), 650);
  };
}
