import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organizacije',
  orgName: 'Ime organizacije',
  createOrg: 'Ustvari organizacijo',
  failedCreateOrg: 'Organizacije ni bilo mogoče ustvariti',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Organizacij ni bilo mogoče naložiti',
  ownSubscription: 'Vsaka organizacija se zaračunava posebej.',
  continueToPayment: 'Nadaljuj na plačilo',
  switchOrg: 'Preklopi organizacijo',
};

export default orgs;
