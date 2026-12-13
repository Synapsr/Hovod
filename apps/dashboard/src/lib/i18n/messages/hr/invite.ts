import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Primili ste pozivnicu',
  joinOrg: 'Pridružite se organizaciji {org} na platformi Hovod',
  invitedAs: 'Pozvani kao {email}',
  accept: 'Prihvati pozivnicu',
  accepting: 'Pridruživanje...',
  createAccountHint: 'Odaberite ime i lozinku za stvaranje računa.',
  signInHint: 'Već imate Hovod račun — prihvaćanjem ćete mu dodati ovu organizaciju.',
  invalid: 'Ova pozivnica nije valjana ili je istekla.',
  loading: 'Učitavanje pozivnice...',
  failedAccept: 'Prihvaćanje pozivnice nije uspjelo',
  passwordHint: '{email} već ima Hovod račun. Unesite lozinku tog računa da biste se pridružili.',
  passwordOf: 'Lozinka za {email}',
  wrongPassword: 'Netočna lozinka za ovaj račun.',
  otherAccount: 'Prijavljeni ste kao {current}. Prihvaćanjem će se ovaj preglednik prijaviti kao {invited}.',
  loadFailed: 'Pozivnicu nije moguće učitati. Provjerite vezu i pokušajte ponovno.',
};

export default invite;
