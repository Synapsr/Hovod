import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Återställ ditt lösenord',
  forgotBody: 'Ange din e-postadress så skickar vi en återställningslänk.',
  sendLink: 'Skicka återställningslänk',
  sending: 'Skickar...',
  sentTitle: 'Kolla din inkorg',
  sentBody: 'Om det finns ett konto för {email} är en återställningslänk på väg.',
  noEmailTitle: 'E-post är inte konfigurerad på den här servern',
  noEmailHint: 'Kommandot skriver ut en engångslänk som gäller i en timme. Kör du Hovod från källkoden? Använd node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Välj ett nytt lösenord',
  newPassword: 'Nytt lösenord',
  confirmPassword: 'Bekräfta lösenordet',
  mismatch: 'Lösenorden stämmer inte överens.',
  updateCta: 'Uppdatera lösenord',
  updating: 'Uppdaterar...',
  doneTitle: 'Lösenordet har uppdaterats',
  doneBody: 'Nu kan du logga in med ditt nya lösenord.',
  invalidToken: 'Återställningslänken är ogiltig eller har gått ut.',
  backToSignIn: 'Tillbaka till inloggningen',
  noEmailBody: 'Den här servern kan inte skicka e-post, så återställningslänken måste komma från serverns administratör, som kan skapa den med det här kommandot:',
  noEmailYourEmail: 'Din e-postadress (fylls i i kommandot)',
  noEmailCommand: 'Kommando för serveradministratören',
  sentHelp: 'Inget efter några minuter? Kontrollera skräppostmappen eller prova en annan adress.',
  tryAnotherEmail: 'Använd en annan e-postadress',
  resetBody: 'Välj ett nytt lösenord för ditt Hovod-konto.',
  requestNewLink: 'Begär en ny länk',
};

export default password;
