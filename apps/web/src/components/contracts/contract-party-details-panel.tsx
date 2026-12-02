'use client';

import {
  CONTRACT_PARTY_PERSONAL_FIELDS,
  CONTRACT_PARTY_SENSITIVE_FIELDS,
  type ContractPartyField,
} from '@esports/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, ErrorBanner, TextField } from '@/components/ui';
import { api, apiPost, apiPut } from '@/lib/api';
import { useCan } from '@/lib/session';

type Details = Partial<Record<ContractPartyField, string | null>>;
type PartyDetailsResponse = { personal: Details; sensitive: Details };
type PartyDetailsStatus = {
  personal: { complete: boolean; populated: number; total: number };
  sensitive: { complete: boolean; populated: number; total: number };
};

export function ContractPartyDetailsPanel({
  contractId,
  editable,
}: {
  contractId: string;
  editable: boolean;
}) {
  const t = useTranslations('contracts.partyDetails');
  const can = useCan();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Partial<Record<ContractPartyField, string>>>({});
  const [dirtyFields, setDirtyFields] = useState<Set<ContractPartyField>>(new Set());
  const [revealed, setRevealed] = useState<Details | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const key = ['contracts', contractId, 'party-details'];
  const details = useQuery({
    queryKey: key,
    queryFn: () => api<PartyDetailsResponse>(`/contracts/${contractId}/party-details`),
  });
  const status = useQuery({
    queryKey: [...key, 'status'],
    queryFn: () => api<PartyDetailsStatus>(`/contracts/${contractId}/party-details/status`),
  });
  const canReveal = can('contracts.view_party_sensitive');

  const save = async () => {
    if (!dirtyFields.size) return;
    setBusy(true);
    setError(null);
    try {
      const patch: Partial<Record<ContractPartyField, string | null>> = {};
      for (const field of dirtyFields) patch[field] = values[field]?.trim() || null;
      const result = await apiPut<PartyDetailsResponse>(
        `/contracts/${contractId}/party-details`,
        patch,
      );
      queryClient.setQueryData(key, result);
      setRevealed(null);
      setDirtyFields(new Set());
      await queryClient.invalidateQueries({ queryKey: [...key, 'status'] });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const reveal = async () => {
    setError(null);
    try {
      const result = await apiPost<{ sensitive: Details }>(
        `/contracts/${contractId}/party-details/reveal`,
      );
      setRevealed(result.sensitive);
    } catch (e) {
      setError(e);
    }
  };

  const fieldLabel = (field: ContractPartyField) => {
    return (t as unknown as (key: string) => string)(`fields.${field}`);
  };
  const renderFields = (fields: readonly ContractPartyField[], sensitive = false) =>
    fields.map((field) => {
      const value = sensitive ? revealed?.[field] : details.data?.personal[field];
      const masked = sensitive ? details.data?.sensitive[field] : null;
      return (
        <TextField
          key={field}
          label={fieldLabel(field)}
          type={
            field === 'dateOfBirth'
              ? 'date'
              : field.toLowerCase().includes('email')
                ? 'email'
                : 'text'
          }
          dir={sensitive ? 'ltr' : undefined}
          optional
          disabled={!editable || (sensitive && !canReveal)}
          value={values[field] ?? (sensitive ? '' : (details.data?.personal[field] ?? ''))}
          placeholder={sensitive ? (value ?? masked ?? '') : undefined}
          onChange={(e) => {
            setValues((current) => ({ ...current, [field]: e.target.value }));
            setDirtyFields((current) => new Set(current).add(field));
          }}
        />
      );
    });

  return (
    <section className="rounded-lg border border-line bg-panel">
      <header className="border-b border-line px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold">{t('title')}</h3>
            <p className="mt-1 text-sm text-muted">{t('lead')}</p>
            {status.data && (
              <p className="mt-2 text-sm text-muted">
                {t('status', {
                  personal: status.data.personal.populated,
                  personalTotal: status.data.personal.total,
                  sensitive: status.data.sensitive.populated,
                  sensitiveTotal: status.data.sensitive.total,
                })}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {canReveal && (
              <Button variant="secondary" onClick={revealed ? () => setRevealed(null) : reveal}>
                {revealed ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
                {revealed ? t('hide') : t('reveal')}
              </Button>
            )}
            {editable && (
              <Button disabled={!dirtyFields.size || busy} onClick={save}>
                {busy ? t('saving') : t('save')}
              </Button>
            )}
          </div>
        </div>
      </header>
      <div className="flex flex-col gap-5 p-5">
        <ErrorBanner error={error ?? details.error ?? status.error} />
        <fieldset>
          <legend className="mb-3 text-sm font-semibold">{t('personal')}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {renderFields(CONTRACT_PARTY_PERSONAL_FIELDS)}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Lock className="size-4" aria-hidden="true" />
            {t('sensitive')}
          </legend>
          {!canReveal && <p className="mb-3 text-sm text-muted">{t('restricted')}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {renderFields(CONTRACT_PARTY_SENSITIVE_FIELDS, true)}
          </div>
        </fieldset>
      </div>
    </section>
  );
}
