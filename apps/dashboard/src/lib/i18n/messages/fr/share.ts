import type { Messages } from '../../types.js';

const share: Messages<'share'> = {
  embedVideo: 'Intégrer la vidéo',
  embedPreview: "Aperçu de l'intégration",
  accentColor: "Couleur d'accentuation",
  titleOverlay: 'Titre en surimpression',
  showTitleOverlay: 'Afficher le titre en surimpression',
  embedCode: "Code d'intégration",
  developer: 'Développeur',
  directEmbedUrl: "URL d'intégration directe",
  hlsManifest: 'Manifeste HLS',
  options: 'Options de lecture',
  autoplay: 'Lecture automatique',
  muted: 'Sans le son',
  loop: 'Boucle',
  captions: 'Sous-titres activés',
  embedParamsHint: "Paramètres d'URL : autoplay=1, muted=1, loop=1, cc=1 (sous-titres), t=<secondes> (début), color=#hex, title=<texte>.",
  customColor: 'Couleur personnalisée',
  customTitle: 'Titre personnalisé',
  colorIndigo: 'Indigo',
  colorBlue: 'Bleu',
  colorCyan: 'Cyan',
  colorEmerald: 'Émeraude',
  colorAmber: 'Ambre',
  colorRose: 'Rose',
  colorPurple: 'Violet',
  colorWhite: 'Blanc',
};

export default share;
