import {
  contactSchema,
  currencyCodeSchema,
  isLei,
  isPhoneNumber,
  type Contact,
  type Entity,
} from '@clockwork/shared/rules';

// An entity's reporting details as the form edits them (F1, 6 Dec 2026): the
// LEI, the reporting currency and the two contacts regulators call. All
// optional; each is checked with the profile's own rules from `shared`.

export const CONTACT_SLOTS = ['primary', 'secondary'] as const;
export type ContactSlot = (typeof CONTACT_SLOTS)[number];
export type ContactField = keyof Contact;

/** A contact as typed: blank strings until it is filled in. */
export type ContactDraft = Readonly<Record<ContactField, string>>;

export interface ReportingDraft {
  readonly lei: string;
  readonly reportingCurrency: string;
  readonly contacts: Readonly<Record<ContactSlot, ContactDraft>>;
}

export type ContactProblems = Partial<Record<ContactField, 'required' | 'invalid'>>;
export interface ReportingProblems {
  lei?: 'invalid';
  reportingCurrency?: 'invalid';
  contacts?: Partial<Record<ContactSlot, ContactProblems>>;
}

const BLANK: ContactDraft = { name: '', email: '', phone: '' };
// An LEI and a currency code are written in capitals; people often type them otherwise.
const code = (value: string) => value.trim().toUpperCase();
const isBlank = (contact: ContactDraft) => Object.values(contact).every((v) => v.trim() === '');

/** The entity's reporting details as the form starts them. */
export function reportingDraftOf(entity: Entity | null): ReportingDraft {
  return {
    lei: entity?.lei ?? '',
    reportingCurrency: entity?.reportingCurrency ?? '',
    contacts: {
      primary: entity?.contacts?.primary ?? BLANK,
      secondary: entity?.contacts?.secondary ?? BLANK,
    },
  };
}

function contactProblems(contact: ContactDraft): ContactProblems {
  const problems: ContactProblems = {};
  if (contact.name.trim() === '') problems.name = 'required';
  const email = contact.email.trim();
  if (email === '') problems.email = 'required';
  else if (!contactSchema.shape.email.safeParse(email).success) problems.email = 'invalid';
  const phone = contact.phone.trim();
  if (phone === '') problems.phone = 'required';
  else if (!isPhoneNumber(phone)) problems.phone = 'invalid';
  return problems;
}

/** What is wrong with the reporting details; a contact left wholly blank is simply absent. */
export function reportingProblems(draft: ReportingDraft): ReportingProblems {
  const problems: ReportingProblems = {};
  const lei = code(draft.lei);
  if (lei !== '' && !isLei(lei)) problems.lei = 'invalid';
  const currency = code(draft.reportingCurrency);
  if (currency !== '' && !currencyCodeSchema.safeParse(currency).success) {
    problems.reportingCurrency = 'invalid';
  }
  const contacts: Partial<Record<ContactSlot, ContactProblems>> = {};
  for (const slot of CONTACT_SLOTS) {
    const contact = draft.contacts[slot];
    const found = isBlank(contact) ? {} : contactProblems(contact);
    if (Object.keys(found).length > 0) contacts[slot] = found;
  }
  if (Object.keys(contacts).length > 0) problems.contacts = contacts;
  return problems;
}

/** The entity's reporting details from a reviewed draft, leaving out what is blank. */
export function reportingFrom(
  draft: ReportingDraft,
): Pick<Entity, 'lei' | 'reportingCurrency' | 'contacts'> {
  const lei = code(draft.lei);
  const currency = code(draft.reportingCurrency);
  const contacts = Object.fromEntries(
    CONTACT_SLOTS.filter((slot) => !isBlank(draft.contacts[slot])).map((slot) => {
      const { name, email, phone } = draft.contacts[slot];
      return [slot, { name: name.trim(), email: email.trim(), phone: phone.trim() }];
    }),
  );
  return {
    ...(lei !== '' && { lei }),
    ...(currency !== '' && { reportingCurrency: currency }),
    ...(Object.keys(contacts).length > 0 && { contacts }),
  };
}
