import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Krepko',
  italic: 'Ležeče',
  bulletList: 'Označen seznam',
  numberedList: 'Oštevilčen seznam',
  link: 'Povezava',
  placeholder: 'Dodajte opis...',
  formatting: 'Oblikovanje',
  linkAddress: 'Naslov povezave',
  applyLink: 'Uporabi',
  removeLink: 'Odstrani povezavo',
  invalidLink: 'Vnesite spletni naslov (https://…) ali e-poštno povezavo (mailto:…).',
  charactersLeft: {
    one: 'Preostane {count} znak',
    two: 'Preostaneta {count} znaka',
    few: 'Preostanejo {count} znaki',
    other: 'Preostane {count} znakov',
  },
};

export default richText;
