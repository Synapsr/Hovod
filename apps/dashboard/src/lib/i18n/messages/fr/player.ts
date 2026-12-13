import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Lecteur vidéo',
  play: 'Lecture',
  pause: 'Pause',
  mute: 'Couper le son',
  unmute: 'Rétablir le son',
  disableSubtitles: 'Désactiver les sous-titres',
  enableSubtitles: 'Activer les sous-titres',
  videoQuality: 'Qualité vidéo',
  auto: 'Auto',
  fullscreen: 'Plein écran',
  exitFullscreen: 'Quitter le plein écran',
  seek: 'Rechercher',
  cannotLoad: 'Cette vidéo ne peut pas être chargée',
  subtitles: 'Sous-titres',
  replay: 'Revoir',
  retry: 'Réessayer',
  reconnecting: 'Reconnexion…',
};

export default player;
