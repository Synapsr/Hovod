import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoplayer',
  play: 'Abspielen',
  pause: 'Pause',
  mute: 'Stummschalten',
  unmute: 'Ton einschalten',
  volume: 'Lautstärke',
  disableSubtitles: 'Untertitel ausblenden',
  enableSubtitles: 'Untertitel einblenden',
  videoQuality: 'Videoqualität',
  quality: 'Qualität',
  auto: 'Automatisch',
  speed: 'Wiedergabegeschwindigkeit',
  speedShort: 'Tempo',
  normalSpeed: 'Normal',
  settings: 'Einstellungen',
  pictureInPicture: 'Bild-im-Bild',
  exitPictureInPicture: 'Bild-im-Bild beenden',
  fullscreen: 'Vollbild',
  exitFullscreen: 'Vollbild beenden',
  seek: 'Wiedergabeposition',
  seekValue: '{time} von {duration}',
  cannotLoad: 'Dieses Video kann nicht geladen werden',
  subtitles: 'Untertitel',
  replay: 'Erneut abspielen',
  retry: 'Erneut versuchen',
  reconnecting: 'Verbindung wird wiederhergestellt…',
};

export default player;
