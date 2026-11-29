import '@fontsource/rajdhani/400.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import './style.css';
import { GameEngine } from './game/engine';
import { UiFeedback } from './ui/feedback';
import { HUD } from './ui/hud';
import { refreshIcons } from './ui/icons';
import { MobileLayout } from './ui/mobile-layout';
import { SetupController } from './ui/setup';
import { TouchControls } from './ui/touch-controls';

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element: ${id}`);
  return found as T;
};

refreshIcons();
const hud = new HUD();
let engine: GameEngine | null = null;

try {
  const game = new GameEngine(byId<HTMLCanvasElement>('game-canvas'), hud);
  engine = game;
  new UiFeedback(game);
  new SetupController(game);
  new TouchControls(game);
  new MobileLayout((blocked) => {
    if (blocked && !game.isPaused && game.currentPhase !== 'menu' && game.currentPhase !== 'matchOver') game.togglePause();
  });
} catch (error) {
  const message = error instanceof Error ? error.message : '未知初始化错误';
  byId('fatal-error').hidden = false;
  byId('fatal-message').textContent = `3D 场景初始化失败：${message}。请使用支持 WebGL 2 的现代浏览器并开启硬件加速。`;
  throw error;
}

byId('pause-button').addEventListener('click', () => engine?.togglePause());
byId('resume-button').addEventListener('click', () => engine?.resume());
byId('pause-restart-button').addEventListener('click', () => engine?.restart());
byId('pause-menu-button').addEventListener('click', () => engine?.returnToMenu());
byId('rematch-button').addEventListener('click', () => engine?.start());
byId('result-setup-button').addEventListener('click', () => engine?.returnToMenu());
byId('sound-button').addEventListener('click', () => engine?.toggleMute());
byId('help-button').addEventListener('click', () => engine?.toggleHelp());
byId('help-close').addEventListener('click', () => engine?.toggleHelp());
byId('fullscreen-button').addEventListener('click', () => void engine?.toggleFullscreen());
