export type OverviewRange = '7d' | '30d' | '90d' | '12m';

export interface OverviewTrendPoint {
  date: string;
  value: number;
}

export interface OverviewBreakdownItem {
  name: string | null;
  count: number;
}

export interface OverviewActivityItem {
  id: string;
  action: string;
  actorDisplayName: string | null;
  targetType: string | null;
  createdAt: string;
}

export interface OverviewDto {
  range: OverviewRange;
  generatedAt: string;
  kpis: {
    teams: { total: number; active: number } | null;
    members: number | null;
    pendingInvitations: number | null;
    work?: { activeProjects: number; openTasks: number; upcomingTrips: number } | null;
  };
  trend: { teamsCreated: OverviewTrendPoint[] } | null;
  breakdown: { teamsByGame: OverviewBreakdownItem[] } | null;
  activity: OverviewActivityItem[] | null;
}
