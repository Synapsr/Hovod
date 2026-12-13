import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Πρόγραμμα αναπαραγωγής βίντεο',
  play: 'Αναπαραγωγή',
  pause: 'Παύση',
  mute: 'Σίγαση',
  unmute: 'Ενεργοποίηση ήχου',
  volume: 'Ένταση',
  disableSubtitles: 'Απενεργοποίηση υποτίτλων',
  enableSubtitles: 'Ενεργοποίηση υποτίτλων',
  videoQuality: 'Ποιότητα βίντεο',
  quality: 'Ποιότητα',
  auto: 'Αυτόματα',
  speed: 'Ταχύτητα αναπαραγωγής',
  speedShort: 'Ταχύτητα',
  normalSpeed: 'Κανονική',
  settings: 'Ρυθμίσεις',
  pictureInPicture: 'Εικόνα σε εικόνα',
  exitPictureInPicture: 'Έξοδος από εικόνα σε εικόνα',
  fullscreen: 'Πλήρης οθόνη',
  exitFullscreen: 'Έξοδος από πλήρη οθόνη',
  seek: 'Μετάβαση σε σημείο',
  seekValue: '{time} από {duration}',
  cannotLoad: 'Δεν είναι δυνατή η φόρτωση του βίντεο',
  subtitles: 'Υπότιτλοι',
  replay: 'Επανάληψη αναπαραγωγής',
  retry: 'Επανάληψη',
  reconnecting: 'Επανασύνδεση…',
};

export default player;
