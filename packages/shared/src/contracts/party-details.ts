import { z } from 'zod';

/**
 * Contract party fields stored outside version snapshots. Personal and sensitive fields are
 * encrypted separately at rest; sensitive values require the dedicated party-sensitive permission.
 */
export const CONTRACT_PARTY_FIELD_REGISTRY = {
  legalName: {
    group: 'personal',
    type: 'text',
    max: 200,
    labelEn: 'Legal name',
    labelAr: 'الاسم القانوني',
  },
  preferredName: {
    group: 'personal',
    type: 'text',
    max: 160,
    labelEn: 'Preferred name',
    labelAr: 'الاسم المفضل',
  },
  nationality: {
    group: 'personal',
    type: 'text',
    max: 80,
    labelEn: 'Nationality',
    labelAr: 'الجنسية',
  },
  dateOfBirth: {
    group: 'personal',
    type: 'date',
    max: 10,
    labelEn: 'Date of birth',
    labelAr: 'تاريخ الميلاد',
  },
  email: {
    group: 'personal',
    type: 'email',
    max: 254,
    labelEn: 'Email',
    labelAr: 'البريد الإلكتروني',
  },
  phone: { group: 'personal', type: 'text', max: 40, labelEn: 'Phone', labelAr: 'الهاتف' },
  address: { group: 'personal', type: 'text', max: 1000, labelEn: 'Address', labelAr: 'العنوان' },
  emergencyContactName: {
    group: 'personal',
    type: 'text',
    max: 160,
    labelEn: 'Emergency contact name',
    labelAr: 'اسم جهة الاتصال للطوارئ',
  },
  emergencyContactRelationship: {
    group: 'personal',
    type: 'text',
    max: 80,
    labelEn: 'Emergency contact relationship',
    labelAr: 'صلة القرابة بجهة الاتصال',
  },
  emergencyContactEmail: {
    group: 'personal',
    type: 'email',
    max: 254,
    labelEn: 'Emergency contact email',
    labelAr: 'بريد جهة الاتصال للطوارئ',
  },
  emergencyContactPhone: {
    group: 'personal',
    type: 'text',
    max: 40,
    labelEn: 'Emergency contact phone',
    labelAr: 'هاتف جهة الاتصال للطوارئ',
  },
  nationalId: {
    group: 'sensitive',
    type: 'text',
    max: 80,
    labelEn: 'National ID',
    labelAr: 'رقم الهوية الوطنية',
  },
  passportNumber: {
    group: 'sensitive',
    type: 'text',
    max: 80,
    labelEn: 'Passport number',
    labelAr: 'رقم جواز السفر',
  },
  taxIdentificationNumber: {
    group: 'sensitive',
    type: 'text',
    max: 80,
    labelEn: 'Tax identification number',
    labelAr: 'رقم التعريف الضريبي',
  },
  bankName: {
    group: 'sensitive',
    type: 'text',
    max: 160,
    labelEn: 'Bank name',
    labelAr: 'اسم البنك',
  },
  bankAccountName: {
    group: 'sensitive',
    type: 'text',
    max: 160,
    labelEn: 'Bank account name',
    labelAr: 'اسم صاحب الحساب',
  },
  bankAccountNumber: {
    group: 'sensitive',
    type: 'text',
    max: 80,
    labelEn: 'Bank account number',
    labelAr: 'رقم الحساب البنكي',
  },
  iban: { group: 'sensitive', type: 'text', max: 64, labelEn: 'IBAN', labelAr: 'رقم الآيبان' },
  swiftCode: {
    group: 'sensitive',
    type: 'text',
    max: 20,
    labelEn: 'SWIFT code',
    labelAr: 'رمز سويفت',
  },
} as const;

export type ContractPartyField = keyof typeof CONTRACT_PARTY_FIELD_REGISTRY;
export type ContractPartyFieldGroup = 'personal' | 'sensitive';
export type ContractPartyFieldInGroup<Group extends ContractPartyFieldGroup> = {
  [Field in ContractPartyField]: (typeof CONTRACT_PARTY_FIELD_REGISTRY)[Field]['group'] extends Group
    ? Field
    : never;
}[ContractPartyField];
export type ContractPartyDetails = Partial<Record<ContractPartyField, string | null>>;

const fieldSchema = (field: (typeof CONTRACT_PARTY_FIELD_REGISTRY)[ContractPartyField]) => {
  const value =
    field.type === 'date'
      ? z.iso.date()
      : field.type === 'email'
        ? z.email().max(field.max)
        : z.string().trim().max(field.max);
  return value.nullable().optional();
};

export const contractPartyDetailsSchema = z
  .object(
    Object.fromEntries(
      Object.entries(CONTRACT_PARTY_FIELD_REGISTRY).map(([key, field]) => [
        key,
        fieldSchema(field),
      ]),
    ) as { [K in ContractPartyField]: ReturnType<typeof fieldSchema> },
  )
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'party_details_empty');

export type ContractPartyDetailsInput = z.infer<typeof contractPartyDetailsSchema>;

export const CONTRACT_PARTY_FIELDS = Object.keys(
  CONTRACT_PARTY_FIELD_REGISTRY,
) as ContractPartyField[];

export const CONTRACT_PARTY_PERSONAL_FIELDS = CONTRACT_PARTY_FIELDS.filter(
  (field) => CONTRACT_PARTY_FIELD_REGISTRY[field].group === 'personal',
) as ContractPartyFieldInGroup<'personal'>[];

export const CONTRACT_PARTY_SENSITIVE_FIELDS = CONTRACT_PARTY_FIELDS.filter(
  (field) => CONTRACT_PARTY_FIELD_REGISTRY[field].group === 'sensitive',
) as ContractPartyFieldInGroup<'sensitive'>[];
