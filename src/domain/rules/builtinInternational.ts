import auRansomware from '../../../rules/regimes/au-ransomware.json';
import auSoci from '../../../rules/regimes/au-soci.json';
import caOsfi from '../../../rules/regimes/ca-osfi.json';
import inCertIn from '../../../rules/regimes/in-cert-in.json';
import sgMas from '../../../rules/regimes/sg-mas.json';
import ukNisOes from '../../../rules/regimes/uk-nis-oes.json';
import ukNisRdsp from '../../../rules/regimes/uk-nis-rdsp.json';
import auRansomwareTemplate from '../../../rules/templates/au-ransomware.json';
import auSociTemplate from '../../../rules/templates/au-soci.json';
import caOsfiTemplate from '../../../rules/templates/ca-osfi.json';
import inCertInTemplate from '../../../rules/templates/in-cert-in.json';
import sgMasTemplate from '../../../rules/templates/sg-mas.json';
import ukNisOesTemplate from '../../../rules/templates/uk-nis-oes.json';
import ukNisRdspTemplate from '../../../rules/templates/uk-nis-rdsp.json';

// The UK, Canadian, Singaporean, Indian and Australian regimes (ADR-42), as
// unvalidated documents: `builtin.ts` validates them with the others, so a
// broken rule still stops the app loading anything.

/** The international regime documents, in the order the library lists them. */
export const INTERNATIONAL_REGIMES: readonly unknown[] = [
  ukNisOes,
  ukNisRdsp,
  caOsfi,
  sgMas,
  inCertIn,
  auSoci,
  auRansomware,
];

/** Their notice templates. */
export const INTERNATIONAL_TEMPLATES: readonly unknown[] = [
  ukNisOesTemplate,
  ukNisRdspTemplate,
  caOsfiTemplate,
  sgMasTemplate,
  inCertInTemplate,
  auSociTemplate,
  auRansomwareTemplate,
];
