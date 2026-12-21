'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flag,
  HardHat,
  IndianRupee,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  KpiCard,
  PageHeader,
  Select,
  StatusBadge,
} from '@/components/ui';
import { apiFetch, buildQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency, humanizeEnum } from '@/lib/format';

interface PlatformStats {
  users: {
    totalOwners: number;
    totalWorkers: number;
    suspendedUsers: number;
    deactivatedUsers: number;
    verifiedUsers: number;
    lockedUsers: number;
  };
  events: {
    totalEvents: number;
    publishedEvents: number;
    ongoingEvents: number;
    pausedEvents: number;
    draftEvents: number;
    cancelledEvents: number;
    completedEvents: number;
  };
  applications: {
    totalApplications: number;
    pendingApplications: number;
    acceptedApplications: number;
    rejectedApplications: number;
  };
  reports: { openReports: number };
  security: { activeSessions: number; activeDeviceTokens: number };
}

interface AnalyticsOverview {
  period: { from: string; to: string; granularity: string };
  growth: {
    newUsers: number;
    previousNewUsers: number;
    newEvents: number;
    previousNewEvents: number;
    newApplications: number;
    previousNewApplications: number;
    seatFillRatePercent: number;
    attendanceMarkedRatePercent: number;
    overdueUnmarkedAttendance: number;
  };
  timeSeries: {
    signups: Array<{ date: string; owners: number; workers: number }>;
    events: Array<{ date: string; created: number; published: number; completed: number; cancelled: number }>;
    applications: Array<{ date: string; submitted: number; accepted: number }>;
  };
  breakdowns: {
    eventsByStatus: Array<{ status: string; count: number }>;
    applicationsByStatus: Array<{ status: string; count: number }>;
    eventsByCategory: Array<{ category: string; count: number }>;
    attendanceByStatus: Array<{ status: string; count: number }>;
    verificationChannels: Array<{ channel: string; count: number }>;
    webhookOutcomes: Array<{ outcome: string; count: number }>;
    salaryByBasis: Array<{
      salaryBasis: string;
      eventCount: number;
      avgSalary: number;
      minSalary: number;
      maxSalary: number;
    }>;
    topCities: Array<{ city: string; owners: number; workers: number; events: number }>;
    categorySupplyDemand: Array<{
      category: string;
      workersAvailable: number;
      slotsNeeded: number;
      slotsFilled: number;
      avgSalary: number | null;
    }>;
  };
}

const CHART_COLORS = ['#0E6245', '#F6B926', '#2563EB', '#10B981', '#F97316', '#DC2626', '#64748B'];

export default function DashboardPage() {
  const { t } = useAuth();
  const [rangeDays, setRangeDays] = useState<'7' | '30' | '90'>('30');
  const granularity = rangeDays === '90' ? 'week' : 'day';

  const statsQuery = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => apiFetch<PlatformStats>('/admin/stats'),
    refetchInterval: 60000,
  });

  const analyticsQuery = useQuery({
    queryKey: ['admin-analytics', rangeDays],
    queryFn: () => {
      const to = new Date();
      const from = new Date(to.getTime() - (Number(rangeDays) - 1) * 24 * 3600 * 1000);
      return apiFetch<AnalyticsOverview>(
        `/admin/analytics/overview${buildQuery({
          from: from.toISOString(),
          to: to.toISOString(),
          granularity,
        })}`,
      );
    },
  });

  const stats = statsQuery.data;
  const analytics = analyticsQuery.data;
  const isRefreshing = statsQuery.isFetching || analyticsQuery.isFetching;

  const refreshAll = () => {
    void statsQuery.refetch();
    void analyticsQuery.refetch();
  };

  return (
    <AdminShell>
      <PageHeader
        title={t('Executive Dashboard', 'நிர்வாக முகப்பு பலகை')}
        subtitle={t(
          'Real-time overview of Cateringzy owners, workforce, events, and trust operations.',
          'உரிமையாளர்கள், பணியாளர்கள், நிகழ்வுகள் மற்றும் பாதுகாப்பு நிலையின் நேரடி பார்வை.',
        )}
        actions={
          <>
            <Select
              value={rangeDays}
              onChange={(e) => setRangeDays(e.target.value as '7' | '30' | '90')}
              aria-label="Date range"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </Select>
            <Button variant="secondary" onClick={refreshAll} loading={isRefreshing}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          </>
        }
      />

      {(statsQuery.isError || analyticsQuery.isError) && (
        <Card className="mb-6">
          {((analyticsQuery.error as { status?: number } | null)?.status === 404 && !statsQuery.isError) ? (
            <div className="flex flex-col gap-1 px-5 py-4 text-xs text-amber-900 bg-amber-50 rounded-xl border border-amber-200">
              <strong className="text-sm font-semibold">Backend update pending deployment on Render</strong>
              <span>
                Your Render API is live and serving basic stats, but the newly added analytics and extended admin endpoints
                (<code>/admin/analytics/overview</code>, <code>/admin/system/health</code>, CSV exports, etc.) are not deployed on Render yet.
                Push the latest <code>backend/</code> changes to GitHub so Render auto-deploys them.
              </span>
            </div>
          ) : (
            <ErrorState
              message={
                (statsQuery.error as Error)?.message ||
                (analyticsQuery.error as Error)?.message ||
                'Failed to load dashboard data.'
              }
              onRetry={refreshAll}
            />
          )}
        </Card>
      )}

      {/* Attention Alert Banners */}
      {stats && ((stats.reports?.openReports ?? 0) > 0 || (analytics?.growth?.overdueUnmarkedAttendance ?? 0) > 0 || (stats.users?.lockedUsers ?? 0) > 0) && (
        <div className="mb-6 grid gap-3 md:grid-cols-3">
          {(stats.reports?.openReports ?? 0) > 0 && (
            <Link
              href="/reports?status=OPEN"
              className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100/80 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Flag className="h-4 w-4 shrink-0 text-amber-700" />
                <span className="font-semibold truncate">
                  {stats.reports?.openReports} Open Safety Report{(stats.reports?.openReports ?? 0) > 1 ? 's' : ''}
                </span>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
          {(analytics?.growth?.overdueUnmarkedAttendance ?? 0) > 0 && (
            <Link
              href="/attendance?overdue=true"
              className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 hover:bg-red-100/80 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className="h-4 w-4 shrink-0 text-red-700" />
                <span className="font-semibold truncate">
                  {analytics?.growth?.overdueUnmarkedAttendance} Overdue Unmarked Shift{(analytics?.growth?.overdueUnmarkedAttendance ?? 0) > 1 ? 's' : ''}
                </span>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
          {(stats.users?.lockedUsers ?? 0) > 0 && (
            <Link
              href="/security"
              className="flex items-center justify-between gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900 hover:bg-orange-100/80 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldAlert className="h-4 w-4 shrink-0 text-orange-700" />
                <span className="font-semibold truncate">
                  {stats.users?.lockedUsers} Temporarily Locked Account{(stats.users?.lockedUsers ?? 0) > 1 ? 's' : ''}
                </span>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
        </div>
      )}

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Catering Owners"
          value={stats?.users?.totalOwners ?? '—'}
          sublabel={`${stats?.users?.verifiedUsers ?? 0} verified users total`}
          icon={Building2}
          accent="green"
        />
        <KpiCard
          label="Catering Workers"
          value={stats?.users?.totalWorkers ?? '—'}
          sublabel={`${stats?.users?.suspendedUsers ?? 0} suspended accounts`}
          delta={
            analytics?.growth
              ? { current: analytics.growth.newUsers, previous: analytics.growth.previousNewUsers }
              : undefined
          }
          icon={HardHat}
          accent="gold"
        />
        <KpiCard
          label="Total Events"
          value={stats?.events?.totalEvents ?? '—'}
          sublabel={`${stats?.events?.publishedEvents ?? 0} published • ${stats?.events?.ongoingEvents ?? 0} live`}
          delta={
            analytics?.growth
              ? { current: analytics.growth.newEvents, previous: analytics.growth.previousNewEvents }
              : undefined
          }
          icon={CalendarDays}
          accent="blue"
        />
        <KpiCard
          label="Applications"
          value={stats?.applications?.totalApplications ?? '—'}
          sublabel={`${stats?.applications?.pendingApplications ?? 0} pending • ${analytics?.growth?.seatFillRatePercent ?? 0}% fill rate`}
          delta={
            analytics?.growth
              ? {
                  current: analytics.growth.newApplications,
                  previous: analytics.growth.previousNewApplications,
                }
              : undefined
          }
          icon={ClipboardList}
          accent="green"
        />
      </div>

      {/* Secondary KPIs */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Attendance Marked"
          value={analytics?.growth ? `${analytics.growth.attendanceMarkedRatePercent}%` : '—'}
          sublabel={`${analytics?.growth?.overdueUnmarkedAttendance ?? 0} overdue unmarked`}
          icon={CheckCircle2}
          accent="green"
        />
        <KpiCard
          label="Open Reports"
          value={stats?.reports?.openReports ?? '—'}
          sublabel="Requires moderation review"
          icon={AlertTriangle}
          accent={(stats?.reports?.openReports ?? 0) > 0 ? 'red' : 'green'}
        />
        <KpiCard
          label="Active Sessions"
          value={stats?.security?.activeSessions ?? '—'}
          sublabel={`${stats?.security?.activeDeviceTokens ?? 0} active FCM tokens`}
          icon={ShieldAlert}
          accent="blue"
        />
        <KpiCard
          label="Completed Events"
          value={stats?.events?.completedEvents ?? '—'}
          sublabel={`${stats?.events?.cancelledEvents ?? 0} cancelled • ${stats?.events?.pausedEvents ?? 0} paused`}
          icon={CalendarDays}
          accent="gold"
        />
      </div>

      {/* Time Series Charts */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">User Signups Trend</h2>
              <p className="text-xs text-ink-muted">Owners vs Workers over selected period</p>
            </div>
          </div>
          {analytics && analytics.timeSeries.signups.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.timeSeries.signups}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E4" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#5D6B65' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5D6B65' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="owners"
                    name="Owners"
                    stroke="#0E6245"
                    fill="#E6F4EE"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="workers"
                    name="Workers"
                    stroke="#F6B926"
                    fill="#FEF5DC"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No signups in this window" description="Try widening the date range to 90 days." />
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">Applications Volume</h2>
              <p className="text-xs text-ink-muted">Submitted vs accepted staffing applications</p>
            </div>
          </div>
          {analytics && analytics.timeSeries.applications.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.timeSeries.applications}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E4" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#5D6B65' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5D6B65' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="submitted" name="Submitted" fill="#0E6245" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="accepted" name="Accepted" fill="#F6B926" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No applications in this window" description="Activity will appear here as workers apply." />
          )}
        </Card>
      </div>

      {/* Category Supply vs Demand & Events by Status */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-ink">Category Supply vs Demand</h2>
            <p className="text-xs text-ink-muted">
              Available workers vs event role slots needed & filled
            </p>
          </div>
          {analytics && analytics.breakdowns.categorySupplyDemand.length > 0 ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.breakdowns.categorySupplyDemand}
                  layout="vertical"
                  margin={{ left: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E4" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#5D6B65' }} />
                  <YAxis
                    type="category"
                    dataKey="category"
                    width={120}
                    tick={{ fontSize: 11, fill: '#141B18' }}
                  />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="workersAvailable" name="Workers" fill="#0E6245" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="slotsNeeded" name="Slots Needed" fill="#F6B926" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="slotsFilled" name="Slots Filled" fill="#2563EB" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No category data yet" description="Create events and assign worker categories to see balance." />
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-ink">Verification Channels</h2>
            <p className="text-xs text-ink-muted">Completed WhatsApp vs SMS OTP verifications</p>
          </div>
          {analytics && analytics.breakdowns.verificationChannels.some((v) => v.count > 0) ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.breakdowns.verificationChannels}
                    dataKey="count"
                    nameKey="channel"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {analytics.breakdowns.verificationChannels.map((entry, idx) => (
                      <Cell key={entry.channel} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No verifications recorded" description="Counts appear once users verify phone numbers." />
          )}
          <div className="mt-3 border-t border-surface-border pt-3 flex items-center justify-between text-xs">
            <span className="text-ink-muted">Webhook Outcomes</span>
            <Link href="/verifications" className="font-semibold text-brand hover:underline">
              Inspect ops →
            </Link>
          </div>
        </Card>
      </div>

      {/* Wage Insights, Top Cities, Event Status Breakdown */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <IndianRupee className="h-4 w-4 text-brand" />
            <div>
              <h2 className="text-sm font-bold text-ink">Wage Insights (Stats Only)</h2>
              <p className="text-xs text-ink-muted">No payment processing on platform</p>
            </div>
          </div>
          {analytics && analytics.breakdowns.salaryByBasis.length > 0 ? (
            <div className="space-y-3">
              {analytics.breakdowns.salaryByBasis.map((row) => (
                <div
                  key={row.salaryBasis}
                  className="rounded-lg border border-surface-border bg-surface-bg p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-ink">
                      {humanizeEnum(row.salaryBasis)}
                    </span>
                    <span className="text-[11px] text-ink-muted">{row.eventCount} events</span>
                  </div>
                  <p className="mt-1 text-lg font-bold text-brand">{formatCurrency(row.avgSalary)}</p>
                  <p className="text-[11px] text-ink-muted">
                    Range: {formatCurrency(row.minSalary)} – {formatCurrency(row.maxSalary)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No wage data" />
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">Top Cities</h2>
              <p className="text-xs text-ink-muted">Marketplace density by city</p>
            </div>
          </div>
          {analytics && analytics.breakdowns.topCities.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-surface-border text-left text-ink-muted">
                    <th className="py-2 font-semibold">City</th>
                    <th className="py-2 text-right font-semibold">Owners</th>
                    <th className="py-2 text-right font-semibold">Workers</th>
                    <th className="py-2 text-right font-semibold">Events</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {analytics.breakdowns.topCities.map((c) => (
                    <tr key={c.city}>
                      <td className="py-2 font-medium text-ink">{c.city}</td>
                      <td className="py-2 text-right tabular-nums">{c.owners}</td>
                      <td className="py-2 text-right tabular-nums">{c.workers}</td>
                      <td className="py-2 text-right font-semibold text-brand tabular-nums">
                        {c.events}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No city data yet" />
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink">Events by Status</h2>
              <p className="text-xs text-ink-muted">Live snapshot across all events</p>
            </div>
            <Link href="/events" className="text-xs font-semibold text-brand hover:underline">
              View all
            </Link>
          </div>
          {analytics && analytics.breakdowns.eventsByStatus.length > 0 ? (
            <div className="space-y-2.5">
              {analytics.breakdowns.eventsByStatus.map((row) => (
                <div key={row.status} className="flex items-center justify-between rounded-lg bg-surface-bg px-3 py-2">
                  <StatusBadge status={row.status} />
                  <span className="text-sm font-bold text-ink tabular-nums">{row.count}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No events created yet" />
          )}
        </Card>
      </div>
    </AdminShell>
  );
}

