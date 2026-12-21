'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  KpiCard,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableSkeleton,
  ToastBanner,
  cn,
} from '@/components/ui';
import { apiFetch, buildQuery, PaginatedResult } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

interface WhatsappMetrics {
  challengesStarted: number;
  challengesVerified: number;
  challengesConsumed: number;
  webhookRequests: number;
  webhookSignatureFailures: number;
  webhookDuplicatesSkipped: number;
  webhookSenderHidden: number;
  webhookSenderMismatch: number;
  webhookWrongRecipient: number;
  rateLimitRejections: number;
}

interface ChallengeRow {
  id: string;
  purpose: string;
  phoneMasked: string;
  clientIp: string | null;
  status: string;
  lastFailureHint: string | null;
  expiresAt: string;
  verifiedAt: string | null;
  createdAt: string;
}

interface WebhookEventRow {
  id: string;
  messageId: string;
  outcome: string;
  receivedAt: string;
}

interface OtpRow {
  id: string;
  phoneMasked: string;
  purpose: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  verifiedAt: string | null;
  createdAt: string;
}

export default function VerificationsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'challenges' | 'webhooks' | 'otp'>('challenges');
  const [challengeStatus, setChallengeStatus] = useState('');
  const [webhookOutcome, setWebhookOutcome] = useState('');
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const metricsQuery = useQuery({
    queryKey: ['admin-wa-metrics'],
    queryFn: () => apiFetch<WhatsappMetrics>('/admin/verifications/whatsapp/metrics'),
  });

  const challengesQuery = useQuery({
    queryKey: ['admin-wa-challenges', challengeStatus, page],
    queryFn: () =>
      apiFetch<PaginatedResult<ChallengeRow>>(
        `/admin/verifications/whatsapp${buildQuery({ status: challengeStatus, page, limit: 20 })}`,
      ),
    enabled: tab === 'challenges',
  });

  const webhooksQuery = useQuery({
    queryKey: ['admin-wa-webhooks', webhookOutcome, page],
    queryFn: () =>
      apiFetch<PaginatedResult<WebhookEventRow>>(
        `/admin/verifications/webhooks${buildQuery({ outcome: webhookOutcome, page, limit: 20 })}`,
      ),
    enabled: tab === 'webhooks',
  });

  const otpQuery = useQuery({
    queryKey: ['admin-otp-meta', page],
    queryFn: () => apiFetch<PaginatedResult<OtpRow>>(`/admin/verifications/otp${buildQuery({ page, limit: 20 })}`),
    enabled: tab === 'otp',
  });

  const cleanupMut = useMutation({
    mutationFn: () => apiFetch('/admin/verifications/cleanup', { method: 'POST' }),
    onSuccess: () => {
      setToast({ type: 'success', message: 'Expired verification records cleaned up.' });
      void qc.invalidateQueries({ queryKey: ['admin-wa-challenges'] });
      void qc.invalidateQueries({ queryKey: ['admin-wa-webhooks'] });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const m = metricsQuery.data;

  return (
    <AdminShell>
      <PageHeader
        title="Verifications & OTP Ops"
        subtitle="Redacted monitoring of WhatsApp inbound verification and SMS OTP attempts. Hashes and raw codes are never exposed."
        actions={
          <>
            <Button
              variant="secondary"
              loading={metricsQuery.isFetching}
              onClick={() => {
                void metricsQuery.refetch();
                void qc.invalidateQueries({ queryKey: ['admin-wa-challenges'] });
                void qc.invalidateQueries({ queryKey: ['admin-wa-webhooks'] });
                void qc.invalidateQueries({ queryKey: ['admin-otp-meta'] });
              }}
            >
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
            <Button
              variant="secondary"
              loading={cleanupMut.isPending}
              onClick={() => cleanupMut.mutate()}
            >
              <Trash2 className="h-4 w-4" />
              Run Cleanup
            </Button>
          </>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard label="WA Started" value={m?.challengesStarted ?? '—'} icon={ShieldCheck} accent="green" />
        <KpiCard label="WA Verified" value={m?.challengesVerified ?? '—'} accent="green" />
        <KpiCard label="Webhook Requests" value={m?.webhookRequests ?? '—'} accent="blue" />
        <KpiCard
          label="Signature Failures"
          value={m?.webhookSignatureFailures ?? '—'}
          accent={m && m.webhookSignatureFailures > 0 ? 'red' : 'green'}
        />
        <KpiCard label="Rate Limited" value={m?.rateLimitRejections ?? '—'} accent="gold" />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {([
            ['challenges', 'WhatsApp Challenges'],
            ['webhooks', 'Webhook Events'],
            ['otp', 'SMS OTP Metadata'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                setPage(1);
              }}
              className={cn(
                'rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors',
                tab === key
                  ? 'border-brand bg-brand text-white'
                  : 'border-surface-border bg-white text-ink-muted hover:bg-surface-muted',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'challenges' && (
          <Select
            value={challengeStatus}
            onChange={(e) => {
              setChallengeStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="VERIFIED">Verified</option>
            <option value="CONSUMED">Consumed</option>
            <option value="EXPIRED">Expired</option>
          </Select>
        )}
        {tab === 'webhooks' && (
          <Select
            value={webhookOutcome}
            onChange={(e) => {
              setWebhookOutcome(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Outcomes</option>
            <option value="MATCHED">Matched</option>
            <option value="DUPLICATE">Duplicate</option>
            <option value="SENDER_HIDDEN">Sender Hidden</option>
            <option value="SENDER_MISMATCH">Sender Mismatch</option>
            <option value="WRONG_RECIPIENT">Wrong Recipient</option>
          </Select>
        )}
      </div>

      <Card className="overflow-hidden">
        {tab === 'challenges' && (
          challengesQuery.isLoading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : challengesQuery.isError ? (
            <ErrorState message={(challengesQuery.error as Error).message} onRetry={() => void challengesQuery.refetch()} />
          ) : !challengesQuery.data?.items.length ? (
            <EmptyState title="No WhatsApp challenges recorded" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-surface-border bg-surface-bg text-left font-semibold uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-4 py-3">Phone (Masked)</th>
                      <th className="px-4 py-3">Purpose</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Failure Hint</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3">Expires</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {challengesQuery.data.items.map((c) => (
                      <tr key={c.id} className="hover:bg-surface-bg/70">
                        <td className="px-4 py-3 font-mono">{c.phoneMasked}</td>
                        <td className="px-4 py-3">{c.purpose}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{c.lastFailureHint || '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(c.createdAt)}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(c.expiresAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination meta={challengesQuery.data.meta} onPageChange={setPage} />
            </>
          )
        )}

        {tab === 'webhooks' && (
          webhooksQuery.isLoading ? (
            <TableSkeleton rows={6} cols={3} />
          ) : webhooksQuery.isError ? (
            <ErrorState message={(webhooksQuery.error as Error).message} onRetry={() => void webhooksQuery.refetch()} />
          ) : !webhooksQuery.data?.items.length ? (
            <EmptyState title="No webhook events logged" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-surface-border bg-surface-bg text-left font-semibold uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-4 py-3">Meta Message ID</th>
                      <th className="px-4 py-3">Outcome</th>
                      <th className="px-4 py-3">Received At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {webhooksQuery.data.items.map((w) => (
                      <tr key={w.id} className="hover:bg-surface-bg/70">
                        <td className="px-4 py-3 font-mono text-ink-muted">{w.messageId}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={w.outcome} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(w.receivedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination meta={webhooksQuery.data.meta} onPageChange={setPage} />
            </>
          )
        )}

        {tab === 'otp' && (
          otpQuery.isLoading ? (
            <TableSkeleton rows={6} cols={5} />
          ) : otpQuery.isError ? (
            <ErrorState message={(otpQuery.error as Error).message} onRetry={() => void otpQuery.refetch()} />
          ) : !otpQuery.data?.items.length ? (
            <EmptyState title="No SMS OTP records" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-surface-border bg-surface-bg text-left font-semibold uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-4 py-3">Phone (Masked)</th>
                      <th className="px-4 py-3">Purpose</th>
                      <th className="px-4 py-3">Attempts</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {otpQuery.data.items.map((o) => (
                      <tr key={o.id} className="hover:bg-surface-bg/70">
                        <td className="px-4 py-3 font-mono">{o.phoneMasked}</td>
                        <td className="px-4 py-3">{o.purpose}</td>
                        <td className="px-4 py-3 tabular-nums">
                          {o.attempts} / {o.maxAttempts}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            status={o.verifiedAt ? 'VERIFIED' : 'PENDING'}
                            label={o.verifiedAt ? 'Verified' : 'Unverified'}
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(o.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination meta={otpQuery.data.meta} onPageChange={setPage} />
            </>
          )
        )}
      </Card>
    </AdminShell>
  );
}

