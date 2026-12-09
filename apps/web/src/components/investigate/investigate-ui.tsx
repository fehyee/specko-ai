import { cn } from '@sic-ai/ui';

export function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function shortenAddress(value: string, left = 6, right = 4) {
  if (value.length <= left + right + 1) return value;
  return `${value.slice(0, left)}…${value.slice(-right)}`;
}

export function statusTone(status: string) {
  switch (status) {
    case 'COMPLETED':
      return 'border-sic-success/35 text-sic-success';
    case 'PARTIAL':
      return 'border-sic-warning/35 text-sic-warning';
    case 'FAILED':
      return 'border-sic-danger/35 text-sic-danger';
    case 'COLLECTING':
    case 'ANALYZING':
      return 'border-sic-primary/35 text-sic-primary';
    default:
      return 'border-sic-border text-sic-muted';
  }
}

export function statusLabel(status: string) {
  switch (status) {
    case 'COLLECTING':
      return 'Collecting';
    case 'ANALYZING':
      return 'Analyzing';
    case 'COMPLETED':
      return 'Completed';
    case 'PARTIAL':
      return 'Partial';
    case 'FAILED':
      return 'Failed';
    case 'PENDING':
      return 'Pending';
    default:
      return status;
  }
}

export function typeTone(type: string) {
  const kind = type.toLowerCase();
  if (kind.includes('wallet')) return 'border-sic-success/30 text-sic-success';
  if (kind.includes('token')) return 'border-sic-primary/30 text-sic-primary';
  if (kind.includes('contract')) return 'border-sic-warning/30 text-sic-warning';
  return 'border-sic-border text-sic-muted';
}

export function severityTone(severity: string) {
  switch (severity) {
    case 'CRITICAL':
    case 'HIGH':
      return 'text-sic-danger';
    case 'MEDIUM':
      return 'text-sic-warning';
    case 'LOW':
      return 'text-sic-primary';
    default:
      return 'text-sic-muted';
  }
}

export function confidenceTone(confidence: string) {
  switch (confidence) {
    case 'HIGH':
      return 'text-sic-success';
    case 'MEDIUM':
      return 'text-sic-primary';
    default:
      return 'text-sic-muted';
  }
}

export function StatusPill({ status, pulse }: { status: string; pulse?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 border px-1.5 py-0.5 font-mono text-[9px] tracking-wide uppercase',
        statusTone(status),
      )}
    >
      {pulse ? (
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
        </span>
      ) : null}
      {statusLabel(status)}
    </span>
  );
}
