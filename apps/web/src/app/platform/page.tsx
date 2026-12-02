'use client';

import type { MemberDto, PlatformOrganizationDto } from '@esports/shared';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  ErrorBanner,
  PageHeader,
  Section,
  Spinner,
  TextField,
  tableClass,
  tdClass,
  thClass,
} from '@/components/ui';
import { api, apiDelete, apiPatch, apiPost, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/mutation';
import { useMe } from '@/lib/session';

function EditOrganizationDialog({
  organization,
  onClose,
}: {
  organization: PlatformOrganizationDto;
  onClose: () => void;
}) {
  const t = useTranslations('platform');
  const tc = useTranslations('common');
  const [name, setName] = useState(organization.name);
  const save = useAction(() => apiPatch(`/platform/organizations/${organization.id}`, { name }), {
    invalidate: [['platform', 'organizations']],
    success: t('organizationSaved'),
    onSuccess: onClose,
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('editOrganization')}
      footer={
        <>
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button
            variant="primary"
            disabled={save.isPending || name.trim().length < 2}
            onClick={() => save.mutate(undefined)}
          >
            {save.isPending ? tc('saving') : tc('saveChanges')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorBanner error={save.error} />
        <TextField
          label={t('organizationName')}
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
      </div>
    </Dialog>
  );
}

function EditMemberDialog({
  organization,
  member,
  onClose,
}: {
  organization: PlatformOrganizationDto;
  member: MemberDto;
  onClose: () => void;
}) {
  const t = useTranslations('platform');
  const tc = useTranslations('common');
  const [displayName, setDisplayName] = useState(member.displayName);
  const save = useAction(
    () =>
      apiPatch(`/platform/organizations/${organization.id}/members/${member.userId}`, {
        displayName,
      }),
    {
      invalidate: [['platform', 'members', organization.id]],
      success: t('memberSaved'),
      onSuccess: onClose,
    },
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('editMember')}
      lead={t('memberProfileNote')}
      footer={
        <>
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button
            variant="primary"
            disabled={save.isPending || displayName.trim().length < 1}
            onClick={() => save.mutate(undefined)}
          >
            {save.isPending ? tc('saving') : tc('saveChanges')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorBanner error={save.error} />
        <TextField
          label={t('displayName')}
          value={displayName}
          maxLength={120}
          onChange={(event) => setDisplayName(event.target.value)}
          autoFocus
        />
      </div>
    </Dialog>
  );
}

type PendingMemberAction = {
  kind: 'suspend' | 'reactivate' | 'remove';
  member: MemberDto;
};

function OrgMembers({ org, onBack }: { org: PlatformOrganizationDto; onBack: () => void }) {
  const t = useTranslations('platform');
  const tc = useTranslations('common');
  const tm = useTranslations('members');
  const [editing, setEditing] = useState<MemberDto | null>(null);
  const [pending, setPending] = useState<PendingMemberAction | null>(null);
  const [reason, setReason] = useState('');
  const members = useQuery({
    queryKey: ['platform', 'members', org.id],
    queryFn: () => api<MemberDto[]>(`/platform/organizations/${org.id}/members`),
  });
  const changeMember = useAction(
    (action: PendingMemberAction) => {
      const base = `/platform/organizations/${org.id}/members/${action.member.userId}`;
      if (action.kind === 'suspend') return apiPost(`${base}/suspend`, reason ? { reason } : {});
      if (action.kind === 'reactivate') return apiPost(`${base}/reactivate`);
      return apiDelete(base);
    },
    {
      invalidate: [['platform', 'members', org.id]],
      success: () => {
        if (!pending) return '';
        return {
          suspend: t('memberSuspended'),
          reactivate: t('memberReactivated'),
          remove: t('memberRemoved'),
        }[pending.kind];
      },
      onSuccess: () => {
        setPending(null);
        setReason('');
      },
    },
  );
  const confirm = pending
    ? {
        suspend: {
          title: t('suspendMemberTitle', { name: pending.member.displayName }),
          body: t('suspendMemberBody'),
          label: t('suspendMember'),
        },
        reactivate: {
          title: t('reactivateMemberTitle', { name: pending.member.displayName }),
          body: t('reactivateMemberBody'),
          label: t('reactivateMember'),
        },
        remove: {
          title: t('removeMemberTitle', { name: pending.member.displayName }),
          body: t('removeMemberBody'),
          label: t('removeMember'),
        },
      }[pending.kind]
    : null;

  return (
    <>
      <PageHeader
        title={t('membersOf', { name: org.name })}
        actions={<Button onClick={onBack}>{t('back')}</Button>}
      />
      {org.archivedAt && (
        <div className="mb-5">
          <Badge tone="brick">{t('archived')}</Badge>
        </div>
      )}
      <Section title={tm('title')}>
        {members.error && (
          <div className="p-5">
            <ErrorBanner error={members.error} />
          </div>
        )}
        {members.isLoading ? (
          <Spinner />
        ) : (
          <ul className="divide-y divide-line">
            {(members.data ?? []).map((member) => (
              <li
                key={member.userId}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <div>
                  <p className="font-medium">{member.displayName}</p>
                  <p className="ltr-text text-sm text-muted">{member.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {member.isOwner && <Badge tone="turf">{tm('owner')}</Badge>}
                  <Badge tone={member.status === 'active' ? 'neutral' : 'brick'}>
                    {member.status === 'active' ? tc('active') : tc('suspended')}
                  </Badge>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(member)}>
                    {t('editMember')}
                  </Button>
                  {member.status === 'active' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-brick"
                      onClick={() => setPending({ kind: 'suspend', member })}
                    >
                      {t('suspendMember')}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setPending({ kind: 'reactivate', member })}
                    >
                      {t('reactivateMember')}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-brick"
                    onClick={() => setPending({ kind: 'remove', member })}
                  >
                    {t('removeMember')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {editing && (
        <EditMemberDialog organization={org} member={editing} onClose={() => setEditing(null)} />
      )}
      {confirm && pending && (
        <ConfirmDialog
          open
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.label}
          danger={pending.kind !== 'reactivate'}
          busy={changeMember.isPending}
          error={changeMember.error}
          onConfirm={() => changeMember.mutate(pending)}
          onClose={() => {
            setPending(null);
            setReason('');
            changeMember.reset();
          }}
        >
          {pending.kind === 'suspend' && (
            <TextField
              label={t('suspendReason')}
              optional
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          )}
        </ConfirmDialog>
      )}
    </>
  );
}

type PendingOrganizationAction = {
  organization: PlatformOrganizationDto;
  kind: 'archive' | 'restore';
};

export default function PlatformPage() {
  const t = useTranslations('platform');
  const locale = useLocale();
  const me = useMe();
  const [selected, setSelected] = useState<PlatformOrganizationDto | null>(null);
  const [editing, setEditing] = useState<PlatformOrganizationDto | null>(null);
  const [pending, setPending] = useState<PendingOrganizationAction | null>(null);
  const orgs = useQuery({
    queryKey: ['platform', 'organizations'],
    queryFn: () => api<PlatformOrganizationDto[]>('/platform/organizations'),
    enabled: me.isPlatformAdmin,
  });
  const updateOrganization = useAction(
    (action: PendingOrganizationAction) =>
      apiPost(`/platform/organizations/${action.organization.id}/${action.kind}`),
    {
      invalidate: [['platform', 'organizations']],
      success: () =>
        pending?.kind === 'archive' ? t('organizationArchived') : t('organizationRestored'),
      onSuccess: () => setPending(null),
    },
  );

  if (!me.isPlatformAdmin)
    return <ErrorBanner error={new ApiError(403, 'forbidden', 'forbidden')} />;
  if (selected) return <OrgMembers org={selected} onBack={() => setSelected(null)} />;

  const confirm = pending
    ? pending.kind === 'archive'
      ? {
          title: t('archiveOrganizationTitle', { name: pending.organization.name }),
          body: t('archiveOrganizationBody'),
          label: t('archiveOrganization'),
        }
      : {
          title: t('restoreOrganizationTitle', { name: pending.organization.name }),
          body: t('restoreOrganizationBody'),
          label: t('restoreOrganization'),
        }
    : null;

  return (
    <>
      <PageHeader title={t('title')} lead={t('lead')} />
      <Section title={t('organizations')}>
        {orgs.isLoading ? (
          <Spinner />
        ) : (
          <div className="relative overflow-x-auto">
            <ErrorBanner error={orgs.error} />
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>{t('organizations')}</th>
                  <th className={thClass}>{t('members')}</th>
                  <th className={thClass}>{t('owners')}</th>
                  <th className={thClass}>{t('created')}</th>
                  <th className={thClass} />
                </tr>
              </thead>
              <tbody>
                {(orgs.data ?? []).map((organization) => (
                  <tr key={organization.id}>
                    <td className={tdClass}>
                      <p className="font-medium">{organization.name}</p>
                      <p className="ltr-text text-sm text-muted">{organization.slug}</p>
                      {organization.archivedAt && (
                        <div className="mt-1">
                          <Badge tone="brick">{t('archived')}</Badge>
                        </div>
                      )}
                    </td>
                    <td className={tdClass}>
                      {organization.activeMemberCount} / {organization.memberCount}
                    </td>
                    <td className={`${tdClass} ltr-text text-sm`}>
                      {organization.ownerEmails.join(', ')}
                    </td>
                    <td className={`${tdClass} whitespace-nowrap`}>
                      {formatDate(organization.createdAt, locale)}
                    </td>
                    <td className={`${tdClass} text-end`}>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setSelected(organization)}>
                          {t('viewMembers')}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(organization)}>
                          {t('editOrganization')}
                        </Button>
                        {organization.archivedAt ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPending({ organization, kind: 'restore' })}
                          >
                            {t('restoreOrganization')}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-brick"
                            onClick={() => setPending({ organization, kind: 'archive' })}
                          >
                            {t('archiveOrganization')}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
      {editing && (
        <EditOrganizationDialog organization={editing} onClose={() => setEditing(null)} />
      )}
      {confirm && pending && (
        <ConfirmDialog
          open
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.label}
          danger={pending.kind === 'archive'}
          busy={updateOrganization.isPending}
          error={updateOrganization.error}
          onConfirm={() => updateOrganization.mutate(pending)}
          onClose={() => {
            setPending(null);
            updateOrganization.reset();
          }}
        />
      )}
    </>
  );
}
