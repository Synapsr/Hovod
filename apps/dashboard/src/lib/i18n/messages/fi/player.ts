import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videosoitin',
  play: 'Toista',
  pause: 'Tauko',
  mute: 'Mykistä',
  unmute: 'Poista mykistys',
  volume: 'Äänenvoimakkuus',
  disableSubtitles: 'Tekstitys pois',
  enableSubtitles: 'Tekstitys päälle',
  videoQuality: 'Videon laatu',
  quality: 'Laatu',
  auto: 'Autom.',
  speed: 'Toistonopeus',
  speedShort: 'Nopeus',
  normalSpeed: 'Normaali',
  settings: 'Asetukset',
  pictureInPicture: 'Kuva kuvassa',
  exitPictureInPicture: 'Poistu kuva kuvassa -tilasta',
  fullscreen: 'Koko näyttö',
  exitFullscreen: 'Poistu koko näytöstä',
  seek: 'Toistokohta',
  seekValue: '{time} / {duration}',
  cannotLoad: 'Videota ei voi ladata',
  subtitles: 'Tekstitykset',
  replay: 'Toista uudelleen',
  retry: 'Yritä uudelleen',
  reconnecting: 'Yhdistetään uudelleen…',
};

export default player;
