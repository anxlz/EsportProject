import { describe, expect, test } from 'bun:test';
import {
  CONTRACT_PARTY_FIELD_REGISTRY,
  CONTRACT_PARTY_PERSONAL_FIELDS,
  CONTRACT_PARTY_SENSITIVE_FIELDS,
  contractPartyDetailsSchema,
} from './party-details';

describe('contract party details', () => {
  test('registry separates personal and sensitive fields', () => {
    expect(CONTRACT_PARTY_FIELD_REGISTRY.nationalId.group).toBe('sensitive');
    expect(CONTRACT_PARTY_FIELD_REGISTRY.emergencyContactName.group).toBe('personal');
    expect(CONTRACT_PARTY_PERSONAL_FIELDS).not.toContain('nationalId');
    expect(CONTRACT_PARTY_SENSITIVE_FIELDS).toContain('iban');
  });

  test('validates partial patches and rejects invalid values or unknown fields', () => {
    expect(
      contractPartyDetailsSchema.parse({
        dateOfBirth: '2000-02-29',
        email: 'person@example.com',
        iban: 'SA1234',
      }),
    ).toMatchObject({ dateOfBirth: '2000-02-29', email: 'person@example.com' });
    expect(contractPartyDetailsSchema.safeParse({ dateOfBirth: '2001-02-29' }).success).toBe(false);
    expect(contractPartyDetailsSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
    expect(contractPartyDetailsSchema.safeParse({ unknown: 'value' }).success).toBe(false);
    expect(contractPartyDetailsSchema.safeParse({}).success).toBe(false);
  });
});
