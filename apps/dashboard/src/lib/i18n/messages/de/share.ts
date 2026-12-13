import type { Messages } from '../../types.js';

const share: Messages<'share'> = {
  embedVideo: 'Video einbetten',
  embedPreview: 'Einbettungsvorschau',
  accentColor: 'Akzentfarbe',
  titleOverlay: 'Titeleinblendung',
  showTitleOverlay: 'Titeleinblendung anzeigen',
  embedCode: 'Einbettungscode',
  developer: 'Entwickler',
  directEmbedUrl: 'Direkte Einbettungs-URL',
  hlsManifest: 'HLS-Manifest',
  options: 'Wiedergabeoptionen',
  autoplay: 'Autoplay',
  muted: 'Stumm',
  loop: 'Schleife',
  captions: 'Untertitel an',
  embedParamsHint: 'URL-Parameter: autoplay=1, muted=1, loop=1, cc=1 (Untertitel), t=<Sekunden> (Startzeit), color=#hex, title=<Text>.',
  customColor: 'Eigene Farbe',
  customTitle: 'Eigener Titel',
  colorIndigo: 'Indigo',
  colorBlue: 'Blau',
  colorCyan: 'Cyan',
  colorEmerald: 'Smaragd',
  colorAmber: 'Bernstein',
  colorRose: 'Rosa',
  colorPurple: 'Lila',
  colorWhite: 'Weiß',
};

export default share;
