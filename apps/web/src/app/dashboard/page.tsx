'use client';

import {
  PERMISSION_DOMAINS,
  PERMISSIONS,
  type OverviewDto,
  type OverviewRange,
} from '@esports/shared';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/ui';
import { DotGridBackground } from '@/components/ui/react-bits/dot-grid-background';
import { SpotlightCard } from '@/components/ui/react-bits/spotlight-card';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/session';

const RANGES: OverviewRange[] = ['7d', '30d', '90d', '12m'];
const RANGE_LABELS: Record<OverviewRange, 'range7d' | 'range30d' | 'range90d' | 'range12m'> = {
  '7d': 'range7d',
  '30d': 'range30d',
  '90d': 'range90d',
  '12m': 'range12m',
};

function Stat({ value, label, href }: { value: string; label: string; href: string }) {
  return (
    <SpotlightCard href={href} data-motion-item="" className="text-start">
      <span
        data-motion-counter={value}
        className="inline-block text-end text-2xl font-semibold text-ink tabular-nums"
        style={{ minWidth: `${value.length}ch` }}
      >
        {value}
      </span>
      <span className="text-sm text-muted">{label}</span>
    </SpotlightCard>
  );
}

function formatBucket(locale: string, value: string) {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export default function OverviewPage() {
  const me = useMe();
  const can = useCan();
  const locale = useLocale();
  const t = useTranslations('overview');
  const tp = useTranslations('permissions');
  const td = useTranslations('permissionDomains');
  const [range, setRange] = useState<OverviewRange>('30d');
  const overview = useQuery({
    queryKey: ['overview', range],
    queryFn: () => api<OverviewDto>(`/overview?range=${range}`),
    enabled: !!me.activeOrganization,
  });

  if (!me.activeOrganization) return null;

  const scopeText = (scope: (typeof me.permissions)[number]['scope']): string | null => {
    if (scope.all) return null;
    const parts: string[] = [];
    if (scope.teamIds.length) parts.push(t('scopeTeams', { count: scope.teamIds.length }));
    if (scope.departmentIds.length)
      parts.push(t('scopeDepartments', { count: scope.departmentIds.length }));
    return t('limitedTo', {
      scope: parts.length === 2 ? t('and', { a: parts[0]!, b: parts[1]! }) : (parts[0] ?? ''),
    });
  };

  const data = overview.data;
  const stats = data
    ? ([
        data.kpis.teams && {
          value: new Intl.NumberFormat(locale).format(data.kpis.teams.total),
          label: t('teamsTotal'),
          href: '/dashboard/teams',
        },
        data.kpis.teams && {
          value: new Intl.NumberFormat(locale).format(data.kpis.teams.active),
          label: t('teamsActive'),
          href: '/dashboard/teams',
        },
        data.kpis.members !== null && {
          value: new Intl.NumberFormat(locale).format(data.kpis.members),
          label: t('activeMembers'),
          href: '/dashboard/members',
        },
        data.kpis.pendingInvitations !== null && {
          value: new Intl.NumberFormat(locale).format(data.kpis.pendingInvitations),
          label: t('pendingInvites', { count: data.kpis.pendingInvitations }),
          href: '/dashboard/members',
        },
        data.kpis.work && {
          value: new Intl.NumberFormat(locale).format(data.kpis.work.activeProjects),
          label: t('activeProjects'),
          href: '/dashboard/projects',
        },
        data.kpis.work && {
          value: new Intl.NumberFormat(locale).format(data.kpis.work.openTasks),
          label: t('openTasks'),
          href: '/dashboard/tasks',
        },
        data.kpis.work && {
          value: new Intl.NumberFormat(locale).format(data.kpis.work.upcomingTrips),
          label: t('upcomingTrips'),
          href: '/dashboard/trips',
        },
      ].filter(Boolean) as { value: string; label: string; href: string }[])
    : [];
  const points = data?.trend?.teamsCreated ?? [];
  const chartWidth = 720;
  const chartHeight = 220;
  const padding = 12;
  const maximum = Math.max(1, ...points.map((point) => point.value));
  const coordinates = points.map((point, index) => {
    const x = padding + (index * (chartWidth - padding * 2)) / Math.max(1, points.length - 1);
    const y = chartHeight - padding - (point.value / maximum) * (chartHeight - padding * 2);
    return `${x},${y}`;
  });
  const maxBreakdown = Math.max(
    1,
    ...(data?.breakdown?.teamsByGame ?? []).map((item) => item.count),
  );
  const timeFormatter = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <div className="relative isolate">
      <DotGridBackground />
      <PageHeader
        title={t('greeting', { name: me.user.displayName })}
        lead={me.activeOrganization.name}
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t('dashboard')}</h2>
        <label className="flex items-center gap-2 text-sm text-muted">
          <span>{t('dateRange')}</span>
          <select
            value={range}
            onChange={(event) => setRange(event.target.value as OverviewRange)}
            className="rounded-md border border-line bg-panel px-3 py-2 text-ink"
          >
            {RANGES.map((item) => (
              <option key={item} value={item}>
                {t(RANGE_LABELS[item])}
              </option>
            ))}
          </select>
        </label>
      </div>

      {overview.isError && (
        <p role="alert" className="mb-5 text-sm text-danger">
          {t('loadError')}
        </p>
      )}

      {overview.isLoading ? (
        <div aria-label={t('loading')} className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="h-24 animate-pulse rounded-lg border border-line bg-panel"
            />
          ))}
        </div>
      ) : (
        stats.length > 0 && (
          <div
            data-motion-stagger
            className="mb-8 grid divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
          >
            {stats.map((stat) => (
              <Stat key={stat.label} {...stat} />
            ))}
          </div>
        )
      )}

      {data && (
        <div className="mb-10 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          {data.trend && (
            <section
              data-motion-reveal
              aria-labelledby="team-trend-heading"
              className="rounded-lg border border-line bg-panel p-5"
            >
              <h3 id="team-trend-heading" className="mb-4 text-base font-semibold">
                {t('teamTrend')}
              </h3>
              {points.length ? (
                <>
                  <svg
                    role="img"
                    aria-label={t('teamTrend')}
                    viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                    className="h-52 w-full overflow-visible text-turf"
                    preserveAspectRatio="none"
                  >
                    <line
                      x1={padding}
                      y1={chartHeight - padding}
                      x2={chartWidth - padding}
                      y2={chartHeight - padding}
                      stroke="currentColor"
                      opacity="0.2"
                    />
                    <polyline
                      points={coordinates.join(' ')}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div className="flex justify-between text-xs text-muted">
                    <span>{formatBucket(locale, points[0]!.date)}</span>
                    <span>{formatBucket(locale, points.at(-1)!.date)}</span>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted">{t('noTrend')}</p>
              )}
            </section>
          )}

          {data.breakdown && (
            <section
              data-motion-reveal
              aria-labelledby="game-breakdown-heading"
              className="rounded-lg border border-line bg-panel p-5"
            >
              <h3 id="game-breakdown-heading" className="mb-4 text-base font-semibold">
                {t('teamsByGame')}
              </h3>
              {data.breakdown.teamsByGame.length ? (
                <ul className="space-y-4">
                  {data.breakdown.teamsByGame.slice(0, 6).map((item) => (
                    <li key={item.name ?? 'unassigned'}>
                      <div className="mb-1 flex justify-between gap-3 text-sm">
                        <span className="truncate">{item.name ?? t('unassignedGame')}</span>
                        <span className="font-medium tabular-nums">{item.count}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-panel-2">
                        <div
                          className="h-full rounded-full bg-turf"
                          style={{ width: `${(item.count / maxBreakdown) * 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{t('noBreakdown')}</p>
              )}
            </section>
          )}

          {data.activity && (
            <section
              data-motion-reveal
              aria-labelledby="recent-activity-heading"
              className="rounded-lg border border-line bg-panel p-5 lg:col-span-2"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <h3 id="recent-activity-heading" className="text-base font-semibold">
                  {t('recentActivity')}
                </h3>
                {can('audit.view') && (
                  <a className="text-sm text-turf hover:underline" href="/dashboard/audit">
                    {t('viewAudit')}
                  </a>
                )}
              </div>
              {data.activity.length ? (
                <ul className="divide-y divide-line">
                  {data.activity.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                    >
                      <span>
                        <span className="font-medium">
                          {item.actorDisplayName ?? t('systemActor')}
                        </span>
                        <span className="text-muted">
                          {' · '}
                          {item.action.replaceAll('.', ' ')}
                          {item.targetType ? ` · ${item.targetType}` : ''}
                        </span>
                      </span>
                      <time className="text-xs text-muted" dateTime={item.createdAt}>
                        {timeFormatter.format(new Date(item.createdAt))}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{t('noActivity')}</p>
              )}
            </section>
          )}
        </div>
      )}

      <section data-motion-reveal aria-labelledby="access-heading" className="max-w-3xl">
        <h2 id="access-heading" className="mb-3 text-lg font-semibold">
          {t('yourAccess')}
        </h2>
        {me.isOwner ? (
          <p className="text-muted">{t('ownerAccess')}</p>
        ) : me.permissions.length === 0 ? (
          <p className="text-muted">{t('noAccess')}</p>
        ) : (
          <dl className="divide-y divide-line rounded-lg border border-line bg-panel">
            {PERMISSION_DOMAINS.map((domain) => {
              const held = me.permissions.filter(
                (permission) => PERMISSIONS[permission.key].domain === domain,
              );
              if (!held.length) return null;
              return (
                <div key={domain} className="grid gap-1 px-5 py-3 sm:grid-cols-[10rem_1fr]">
                  <dt className="font-medium">{td(domain)}</dt>
                  <dd>
                    <ul className="flex flex-col gap-0.5 text-[0.9375rem]">
                      {held.map((permission) => {
                        const limit = scopeText(permission.scope);
                        return (
                          <li key={permission.key}>
                            {tp(permission.key)}
                            {limit && (
                              <span className="text-muted">
                                {locale === 'ar' ? '، ' : ', '}
                                {limit}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </section>
    </div>
  );
}
