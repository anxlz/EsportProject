'use client';

import type { ProjectDto, TaskDto, TripDto } from '@esports/shared';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  PageHeader,
  SelectField,
  Spinner,
  TextArea,
  TextField,
} from '@/components/ui';
import { api, apiPost } from '@/lib/api';
import { useAction } from '@/lib/mutation';
import { useCan } from '@/lib/session';

export type WorkPageKind = 'projects' | 'tasks' | 'myTasks' | 'trips';

const endpoint = (kind: WorkPageKind) =>
  kind === 'projects' ? 'projects' : kind === 'trips' ? 'trips' : 'tasks';

export function WorkPage({ kind }: { kind: WorkPageKind }) {
  const t = useTranslations('work');
  const common = useTranslations('common');
  const locale = useLocale();
  const can = useCan();
  const [formOpen, setFormOpen] = useState(false);
  const url = endpoint(kind);
  const list = useQuery({
    queryKey: ['work', url, kind === 'myTasks'],
    queryFn: () =>
      api<ProjectDto[] | TaskDto[] | TripDto[]>(
        kind === 'myTasks' ? '/tasks?mine=true' : `/${url}`,
      ),
  });
  const projects = useQuery({
    queryKey: ['work', 'projects'],
    queryFn: () => api<ProjectDto[]>('/projects'),
    enabled: (kind === 'tasks' || kind === 'myTasks') && can('projects.view'),
  });
  const create = useAction((body: Record<string, unknown>) => apiPost(`/${url}`, body), {
    invalidate: [['work', url]],
    success: t('created'),
    onSuccess: () => setFormOpen(false),
  });
  const canCreate =
    kind === 'projects'
      ? can('projects.create')
      : kind === 'trips'
        ? can('trips.create')
        : can('tasks.create');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? '').trim();
    let body: Record<string, unknown>;
    if (kind === 'projects') {
      body = {
        name: value('name'),
        description: value('description') || null,
        startDate: value('startDate') || null,
        dueDate: value('dueDate') || null,
      };
    } else if (kind === 'trips') {
      body = {
        title: value('title'),
        destination: value('destination'),
        purpose: value('purpose') || null,
        startDate: value('startDate'),
        endDate: value('endDate'),
      };
    } else {
      body = {
        title: value('title'),
        description: value('description') || null,
        projectId: value('projectId') || null,
        dueDate: value('dueDate') || null,
      };
    }
    create.mutate(body);
  }

  const items = (list.data ?? []) as (ProjectDto | TaskDto | TripDto)[];
  return (
    <>
      <PageHeader
        title={t(`${kind}.title`)}
        lead={t(`${kind}.lead`)}
        actions={
          canCreate && (
            <Button variant="primary" onClick={() => setFormOpen((open) => !open)}>
              {formOpen ? common('cancel') : common('create')}
            </Button>
          )
        }
      />
      {formOpen && (
        <form
          onSubmit={submit}
          className="mb-6 grid gap-4 rounded-lg border border-line bg-panel p-5 sm:grid-cols-2"
        >
          {kind === 'projects' ? (
            <>
              <TextField name="name" label={t('fields.name')} required maxLength={160} />
              <TextArea name="description" label={t('fields.description')} />
              <TextField name="startDate" label={t('fields.startDate')} type="date" />
              <TextField name="dueDate" label={t('fields.dueDate')} type="date" />
            </>
          ) : kind === 'trips' ? (
            <>
              <TextField name="title" label={t('fields.title')} required maxLength={160} />
              <TextField
                name="destination"
                label={t('fields.destination')}
                required
                maxLength={200}
              />
              <TextArea name="purpose" label={t('fields.purpose')} />
              <TextField name="startDate" label={t('fields.startDate')} type="date" required />
              <TextField name="endDate" label={t('fields.endDate')} type="date" required />
            </>
          ) : (
            <>
              <TextField name="title" label={t('fields.title')} required maxLength={200} />
              {can('projects.view') && (
                <SelectField name="projectId" label={t('fields.project')} optional>
                  <option value="">{t('noProject')}</option>
                  {(projects.data ?? []).map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </SelectField>
              )}
              <TextArea name="description" label={t('fields.description')} />
              <TextField name="dueDate" label={t('fields.dueDate')} type="date" />
            </>
          )}
          <div className="flex items-center gap-3 sm:col-span-2">
            <Button type="submit" variant="primary" disabled={create.isPending}>
              {create.isPending ? common('saving') : common('save')}
            </Button>
            <ErrorBanner error={create.error} />
          </div>
        </form>
      )}
      <ErrorBanner error={list.error ?? projects.error} />
      {list.isLoading || ((kind === 'tasks' || kind === 'myTasks') && projects.isLoading) ? (
        <Spinner />
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-line bg-panel">
          <EmptyState title={t('empty')} lead={canCreate ? t('emptyLead') : undefined} />
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
              <div className="min-w-0 flex-1">
                <h2 className="font-medium">{'name' in item ? item.name : item.title}</h2>
                {'description' in item && item.description && (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{item.description}</p>
                )}
                {'projectName' in item && (
                  <p className="mt-1 text-sm text-muted">
                    {item.projectName ?? t('noProject')}
                    {item.assigneeName ? ` · ${item.assigneeName}` : ''}
                    {item.dueDate
                      ? ` · ${new Intl.DateTimeFormat(locale).format(new Date(`${item.dueDate}T12:00:00`))}`
                      : ''}
                  </p>
                )}
                {'destination' in item && (
                  <p className="mt-1 text-sm text-muted">
                    {item.destination} · {item.startDate} – {item.endDate}
                  </p>
                )}
                {'startDate' in item && !('destination' in item) && (
                  <p className="mt-1 text-sm text-muted">
                    {[item.startDate, item.dueDate].filter(Boolean).join(' – ')}
                  </p>
                )}
              </div>
              <Badge tone="neutral">{t(`statuses.${item.status}`)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
