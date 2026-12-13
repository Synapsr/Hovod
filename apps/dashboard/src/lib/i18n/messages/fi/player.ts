import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videosoitin',
  play: 'Toista',
  pause: 'Tauko',
  mute: 'Mykistä',
  unmute: 'Poista mykistys',
  disableSubtitles: 'Poista tekstitys käytöstä',
  enableSubtitles: 'Ota tekstitys käyttöön',
  videoQuality: 'Videon laatu',
  auto: 'Autom.',
  fullscreen: 'Koko näyttö',
  exitFullscreen: 'Poistu koko näytöstä',
  seek: 'Siirry',
  cannotLoad: 'Videota ei voi ladata',
  subtitles: 'Tekstitykset',
  replay: 'Toista uudelleen',
  retry: 'Yritä uudelleen',
  reconnecting: 'Yhdistetään uudelleen…',
};

export default player;
