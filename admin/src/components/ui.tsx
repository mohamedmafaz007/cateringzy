'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  Loader2,
  X,
} from 'lucide-react';
import { downloadCsvExport, PaginatedMeta } from '@/lib/api';
import { humanizeEnum } from '@/lib/format';

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'gold';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-brand text-white hover:bg-brand-dark border border-transparent shadow-sm',
    secondary: 'bg-white text-ink border border-surface-border hover:bg-surface-muted',
    danger: 'bg-red-600 text-white hover:bg-red-700 border border-transparent shadow-sm',
    ghost: 'bg-transparent text-ink-muted hover:bg-surface-muted hover:text-ink border border-transparent',
    gold: 'bg-brand-gold text-brand-dark hover:brightness-95 border border-transparent font-semibold shadow-sm',
  };
  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'px-2.5 py-1.5 text-xs gap-1.5',
    md: 'px-3.5 py-2 text-sm gap-2',
    lg: 'px-5 py-2.5 text-sm gap-2',
  };
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-surface-border bg-white shadow-[0_1px_2px_rgba(20,27,24,0.04)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

const BADGE_MAP: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PRESENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CONSUMED: 'bg-teal-50 text-teal-700 border-teal-200',
  COMPLETED: 'bg-blue-50 text-blue-700 border-blue-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  OK: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  MATCHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',

  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  OPEN: 'bg-amber-50 text-amber-800 border-amber-200',
  UNDER_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  PAUSED: 'bg-amber-50 text-amber-800 border-amber-200',
  ONGOING: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  UNMARKED: 'bg-slate-100 text-slate-700 border-slate-200',
  DISMISSED: 'bg-slate-100 text-slate-600 border-slate-200',
  EXPIRED: 'bg-slate-100 text-slate-600 border-slate-200',
  WITHDRAWN: 'bg-slate-100 text-slate-600 border-slate-200',
  DEACTIVATED: 'bg-slate-100 text-slate-600 border-slate-200',

  SUSPENDED: 'bg-red-50 text-red-700 border-red-200',
  CANCELLED: 'bg-red-50 text-red-700 border-red-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
  ABSENT: 'bg-red-50 text-red-700 border-red-200',
  ERROR: 'bg-red-50 text-red-700 border-red-200',
  DEGRADED: 'bg-red-50 text-red-700 border-red-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  DUPLICATE: 'bg-slate-100 text-slate-600 border-slate-200',
  SIGNATURE_INVALID: 'bg-red-50 text-red-700 border-red-200',
  SENDER_HIDDEN: 'bg-orange-50 text-orange-700 border-orange-200',
  SENDER_MISMATCH: 'bg-orange-50 text-orange-700 border-orange-200',
  WRONG_RECIPIENT: 'bg-orange-50 text-orange-700 border-orange-200',

  OWNER: 'bg-brand-light text-brand border-brand/20',
  WORKER: 'bg-brand-gold-light text-amber-900 border-brand-gold/40',
  ADMIN: 'bg-brand-dark text-white border-brand-dark',
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status?: string | null;
  label?: string;
  className?: string;
}) {
  const key = (status || '').toUpperCase();
  const styles = BADGE_MAP[key] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap',
        styles,
        className,
      )}
    >
      {label || humanizeEnum(status)}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sublabel,
  delta,
  icon: Icon,
  accent = 'green',
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  delta?: { current: number; previous: number };
  icon?: React.ComponentType<{ className?: string }>;
  accent?: 'green' | 'gold' | 'red' | 'blue';
}) {
  const accentStyles: Record<string, string> = {
    green: 'bg-brand-light text-brand',
    gold: 'bg-brand-gold-light text-amber-800',
    red: 'bg-red-50 text-red-600',
    blue: 'bg-blue-50 text-blue-600',
  };

  let deltaPct: number | null = null;
  if (delta) {
    if (delta.previous === 0) {
      deltaPct = delta.current > 0 ? 100 : 0;
    } else {
      deltaPct = Math.round(((delta.current - delta.previous) / delta.previous) * 100);
    }
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-muted truncate">
            {label}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-ink tabular-nums">{value}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            {deltaPct !== null && (
              <span
                className={cn(
                  'inline-flex items-center rounded px-1.5 py-0.5 font-semibold',
                  deltaPct >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700',
                )}
              >
                {deltaPct >= 0 ? '+' : ''}
                {deltaPct}%
              </span>
            )}
            {sublabel && <span className="truncate">{sublabel}</span>}
          </div>
        </div>
        {Icon && (
          <div
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
              accentStyles[accent],
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </Card>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-light focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15',
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-light focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15',
        className,
      )}
      {...props}
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-ink/40 backdrop-blur-[1px]" onClick={onClose} />
      <div
        className={cn(
          'relative z-10 w-full rounded-2xl border border-surface-border bg-white shadow-xl max-h-[90vh] flex flex-col',
          maxWidth,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-surface-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmVariant = 'danger',
  placeholder = 'Enter a clear audit reason (minimum 3 characters)...',
  loading = false,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: 'danger' | 'primary';
  placeholder?: string;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  const valid = reason.trim().length >= 3;

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <p className="text-sm text-ink-muted">{description}</p>
      <div className="mt-4">
        <label className="mb-1.5 block text-xs font-semibold text-ink">
          Audit Reason <span className="text-red-500">*</span>
        </label>
        <Textarea
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={placeholder}
          autoFocus
        />
        {!valid && reason.length > 0 && (
          <p className="mt-1 text-xs text-red-600">Please enter at least 3 characters.</p>
        )}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button
          variant={confirmVariant}
          disabled={!valid}
          loading={loading}
          onClick={() => onConfirm(reason.trim())}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function Pagination({
  meta,
  onPageChange,
}: {
  meta?: PaginatedMeta;
  onPageChange: (page: number) => void;
}) {
  if (!meta || meta.total === 0) return null;
  const start = (meta.page - 1) * meta.limit + 1;
  const end = Math.min(meta.total, meta.page * meta.limit);

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-surface-border px-4 py-3 text-xs text-ink-muted sm:flex-row">
      <span>
        Showing <strong className="text-ink">{start}</strong>–<strong className="text-ink">{end}</strong> of{' '}
        <strong className="text-ink">{meta.total}</strong>
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={meta.page <= 1}
          onClick={() => onPageChange(meta.page - 1)}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </Button>
        <span className="px-2 font-medium text-ink">
          Page {meta.page} / {meta.totalPages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={meta.page >= meta.totalPages}
          onClick={() => onPageChange(meta.page + 1)}
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="p-4 space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((__, j) => (
            <div key={j} className="h-4 animate-pulse rounded bg-surface-muted" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title = 'No records found',
  description = 'Try adjusting your search or filter criteria.',
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-ink-light">
        <Inbox className="h-6 w-6" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-ink-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message = 'Unable to load data.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
        <AlertCircle className="h-6 w-6" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-ink">Failed to load</h3>
      <p className="mt-1 max-w-md text-xs text-red-600">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function CsvExportButton({ entity, label = 'Export CSV' }: { entity: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleExport = async () => {
    setBusy(true);
    setErr(null);
    try {
      await downloadCsvExport(entity);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-end">
      <Button variant="secondary" size="md" loading={busy} onClick={handleExport}>
        <Download className="h-4 w-4" />
        {label}
      </Button>
      {err && <span className="mt-1 text-[11px] text-red-600">{err}</span>}
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { type: 'success' | 'error'; message: string } | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;
  return (
    <div
      className={cn(
        'mb-4 flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm',
        toast.type === 'success'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : 'border-red-200 bg-red-50 text-red-800',
      )}
    >
      <span>{toast.message}</span>
      <button type="button" onClick={onDismiss} className="opacity-70 hover:opacity-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

