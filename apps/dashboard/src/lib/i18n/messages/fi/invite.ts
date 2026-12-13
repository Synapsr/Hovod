import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Sinut on kutsuttu',
  joinOrg: 'Liity organisaatioon {org} Hovodissa',
  invitedAs: 'Kutsuttu osoitteella {email}',
  accept: 'Hyväksy kutsu',
  accepting: 'Liitytään...',
  createAccountHint: 'Valitse nimi ja salasana luodaksesi tilisi.',
  signInHint: 'Sinulla on jo Hovod-tili – kun hyväksyt kutsun, tämä organisaatio lisätään siihen.',
  invalid: 'Tämä kutsu on virheellinen tai vanhentunut.',
  loading: 'Ladataan kutsua...',
  failedAccept: 'Kutsua ei voitu hyväksyä',
  passwordHint: 'Osoitteella {email} on jo Hovod-tili. Liity antamalla tilin salasana.',
  passwordOf: 'Tilin {email} salasana',
  wrongPassword: 'Väärä salasana tälle tilille.',
  otherAccount: 'Olet kirjautuneena tilillä {current}. Hyväksyminen kirjaa tämän selaimen tilille {invited}.',
  loadFailed: 'Kutsun lataaminen epäonnistui. Tarkista yhteys ja yritä uudelleen.',
};

export default invite;
