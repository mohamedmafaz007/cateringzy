'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Bell,
  Clock,
  Database,
  HardDrive,
  MessageCircle,
  RefreshCw,
  Server,
  Smartphone,
} from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import { Button, Card, ErrorState, KpiCard, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { formatDateTime, formatUptime } from '@/lib/format';

interface SystemHealth {
  status: 'ok' | 'degraded';
  nodeEnv: string;
  uptimeSeconds: number;
  timestamp: string;
  services: {
    database: { status: 'ok' | 'error'; latencyMs: number };
    redis: { status: string; enabled: boolean };
    firebaseFcm: { configured: boolean };
    whatsappVerification: { enabled: boolean; challengeTtlSeconds: number; retentionHours: number };
    sms: { provider: string };
    storage: { driver: string };
    reminders: { leadTimeMinutes: number; pollIntervalMs: number };
  };
  runtime: {
    nodeVersion: string;
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
}

export default function SystemHealthPage() {
  const query = useQuery({
    queryKey: ['admin-system-health'],
    queryFn: () => apiFetch<SystemHealth>('/admin/system/health'),
    refetchInterval: 30000,
  });

  const h = query.data;

  return (
    <AdminShell>
      <PageHeader
        title="System Health"
        subtitle="Live runtime status and service capability flags (zero secrets exposed)."
        actions={
          <Button variant="secondary" loading={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        }
      />

      {query.isLoading ? (
        <Card>
          <TableSkeleton rows={6} cols={3} />
        </Card>
      ) : query.isError || !h ? (
        <Card>
          <ErrorState message={(query.error as Error)?.message || 'Health check failed.'} onRetry={() => void query.refetch()} />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Overall Status"
              value={h.status.toUpperCase()}
              sublabel={`Environment: ${h.nodeEnv}`}
              icon={Activity}
              accent={h.status === 'ok' ? 'green' : 'red'}
            />
            <KpiCard
              label="PostgreSQL Latency"
              value={`${h.services.database.latencyMs} ms`}
              sublabel={`Status: ${h.services.database.status}`}
              icon={Database}
              accent={h.services.database.status === 'ok' ? 'green' : 'red'}
            />
            <KpiCard
              label="Uptime"
              value={formatUptime(h.uptimeSeconds)}
              sublabel={`Node ${h.runtime.nodeVersion}`}
              icon={Server}
              accent="blue"
            />
            <KpiCard
              label="Memory (Heap / RSS)"
              value={`${h.runtime.heapUsedMb} MB`}
              sublabel={`Total heap ${h.runtime.heapTotalMb} MB • RSS ${h.runtime.rssMb} MB`}
              icon={HardDrive}
              accent="gold"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Card className="p-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Database className="mt-0.5 h-5 w-5 text-brand" />
                <div>
                  <h3 className="text-sm font-bold text-ink">Redis Cache & Limits</h3>
                  <p className="text-xs text-ink-muted">
                    {h.services.redis.enabled ? 'Distributed mode enabled' : 'In-memory fallback active'}
                  </p>
                </div>
              </div>
              <StatusBadge status={h.services.redis.status === 'ok' ? 'OK' : 'DRAFT'} label={h.services.redis.status} />
            </Card>

            <Card className="p-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Bell className="mt-0.5 h-5 w-5 text-brand" />
                <div>
                  <h3 className="text-sm font-bold text-ink">Firebase Cloud Messaging</h3>
                  <p className="text-xs text-ink-muted">Push notifications multicast engine</p>
                </div>
              </div>
              <StatusBadge
                status={h.services.firebaseFcm.configured ? 'ACTIVE' : 'PAUSED'}
                label={h.services.firebaseFcm.configured ? 'Configured' : 'Missing'}
              />
            </Card>

            <Card className="p-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <MessageCircle className="mt-0.5 h-5 w-5 text-brand" />
                <div>
                  <h3 className="text-sm font-bold text-ink">WhatsApp Verification</h3>
                  <p className="text-xs text-ink-muted">
                    TTL: {h.services.whatsappVerification.challengeTtlSeconds}s • Retention: {h.services.whatsappVerification.retentionHours}h
                  </p>
                </div>
              </div>
              <StatusBadge
                status={h.services.whatsappVerification.enabled ? 'ACTIVE' : 'DEACTIVATED'}
                label={h.services.whatsappVerification.enabled ? 'Enabled' : 'Disabled'}
              />
            </Card>

            <Card className="p-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Smartphone className="mt-0.5 h-5 w-5 text-brand" />
                <div>
                  <h3 className="text-sm font-bold text-ink">SMS OTP Provider</h3>
                  <p className="text-xs text-ink-muted">Fallback verification channel</p>
                </div>
              </div>
              <StatusBadge status="ACTIVE" label={h.services.sms.provider} />
            </Card>

            <Card className="p-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <HardDrive className="mt-0.5 h-5 w-5 text-brand" />
                <div>
                  <h3 className="text-sm font-bold text-ink">Media Storage</h3>
                  <p className="text-xs text-ink-muted">Profile photo storage backend</p>
                </div>
              </div>
              <StatusBadge status="ACTIVE" label={h.services.storage.driver} />
            </Card>

            <Card className="p-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-5 w-5 text-brand" />
                <div>
                  <h3 className="text-sm font-bold text-ink">Reminder Scheduler</h3>
                  <p className="text-xs text-ink-muted">
                    Lead: {h.services.reminders.leadTimeMinutes}m • Poll: {Math.round(h.services.reminders.pollIntervalMs / 1000)}s
                  </p>
                </div>
              </div>
              <StatusBadge status="OK" label="Running" />
            </Card>
          </div>

          <p className="text-right text-xs text-ink-light">
            Snapshot captured at {formatDateTime(h.timestamp)}
          </p>
        </div>
      )}
    </AdminShell>
  );
}

