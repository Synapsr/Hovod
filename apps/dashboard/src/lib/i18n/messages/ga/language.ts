import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Teanga',
  search: 'Cuardaigh teanga',
  noResults: 'Níor aimsíodh teanga',
  changed: 'Athraíodh an teanga go {language}',
  loadFailed: 'Níorbh fhéidir aistriú go {language}',
  saveFailed: 'Níorbh fhéidir an teanga a shábháil i do chuntas',
  saveFailedDesc: 'Níl sí i bhfeidhm ach sa bhrabhsálaí seo. Roghnaigh arís í ar ball chun í a úsáid ar do ghléasanna eile.',
  trigger: 'Teanga: {language}',
};

export default language;
