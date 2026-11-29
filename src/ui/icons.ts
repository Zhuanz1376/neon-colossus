import { createIcons, Keyboard, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide';

const icons = { Keyboard, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX, X };

export const refreshIcons = (): void => {
  createIcons({ icons, attrs: { 'stroke-width': 1.7 } });
};
