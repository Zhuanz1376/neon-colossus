const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing mobile layout element: ${id}`);
  return found as T;
};

type OrientationLock = (orientation: 'landscape') => Promise<void>;

export class MobileLayout {
  private readonly gate = element('orientation-gate');
  private readonly portrait = window.matchMedia('(orientation: portrait)');
  private readonly coarsePointer = window.matchMedia('(pointer: coarse)');
  private blocked = false;

  constructor(private readonly onBlockedChange: (blocked: boolean) => void) {
    this.portrait.addEventListener('change', this.update);
    this.coarsePointer.addEventListener('change', this.update);
    element('rotate-phone-button').addEventListener('click', this.requestLandscape);
    this.update();
  }

  private update = (): void => {
    this.blocked = this.coarsePointer.matches && this.portrait.matches;
    this.gate.hidden = !this.blocked;
    this.gate.setAttribute('aria-hidden', String(!this.blocked));
    document.body.classList.toggle('orientation-blocked', this.blocked);
    this.onBlockedChange(this.blocked);
  };

  private requestLandscape = async (): Promise<void> => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & { lock?: OrientationLock };
      await orientation.lock?.('landscape');
    } catch {
      this.gate.querySelector('p')?.setAttribute('data-lock-failed', 'true');
    }
  };
}
