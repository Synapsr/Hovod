import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Lecteur vidéo',
  play: 'Lecture',
  pause: 'Pause',
  mute: 'Couper le son',
  unmute: 'Rétablir le son',
  volume: 'Volume',
  disableSubtitles: 'Masquer les sous-titres',
  enableSubtitles: 'Afficher les sous-titres',
  videoQuality: 'Qualité vidéo',
  quality: 'Qualité',
  auto: 'Auto',
  speed: 'Vitesse de lecture',
  speedShort: 'Vitesse',
  normalSpeed: 'Normale',
  settings: 'Réglages',
  pictureInPicture: 'Image dans l’image',
  exitPictureInPicture: 'Quitter l’image dans l’image',
  fullscreen: 'Plein écran',
  exitFullscreen: 'Quitter le plein écran',
  seek: 'Position de lecture',
  seekValue: '{time} sur {duration}',
  cannotLoad: 'Cette vidéo ne peut pas être chargée',
  subtitles: 'Sous-titres',
  replay: 'Revoir',
  retry: 'Réessayer',
  reconnecting: 'Reconnexion…',
};

export default player;
