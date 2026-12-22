import React from 'react';
import '../../styles/commonEnterprise.css';

export function CardSkeleton({ count = 4, height = 88 }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(160px, 1fr))`, gap: 12 }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="ent-skeleton" style={{ height }} aria-hidden="true" />
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 5 }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0' }} aria-label="Loading records">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 10 }}>
          {Array.from({ length: columns }).map((__, c) => (
            <div key={c} className="ent-skeleton" style={{ height: 22 }} aria-hidden="true" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title = 'No records found', description = 'Try adjusting your filters or date range.' }) {
  return (
    <div className="ent-state-box">
      <p className="ent-state-title">{title}</p>
      <p className="ent-state-desc">{description}</p>
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', description = 'Please check your connection and try again.', onRetry }) {
  return (
    <div className="ent-state-box is-error" role="alert">
      <p className="ent-state-title" style={{ color: '#991b1b' }}>{title}</p>
      <p className="ent-state-desc" style={{ color: '#b91c1c' }}>{description}</p>
      {onRetry && (
        <button type="button" className="ent-retry-btn" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

const TONE_MAP = {
  PRESENT: 'success',
  APPROVED: 'success',
  COMPLETED: 'success',
  ACTIVE: 'success',
  HALF_DAY: 'warning',
  EARLY_EXIT: 'warning',
  PENDING: 'warning',
  PENDING_L2: 'warning',
  PENDING_VERIFICATION: 'warning',
  IN_PROGRESS: 'info',
  IN_REVIEW: 'info',
  ON_DUTY: 'info',
  LEAVE: 'info',
  ABSENT: 'danger',
  REJECTED: 'danger',
  OVERDUE: 'danger',
  CANCELLED: 'neutral',
  HOLIDAY: 'purple',
  WEEKEND: 'neutral',
  WEEKLY_OFF: 'neutral',
};

export function StatusBadge({ status, label }) {
  const key = String(status || '').toUpperCase().trim();
  const tone = TONE_MAP[key] || 'neutral';
  const text = label || String(status || '-').replace(/_/g, ' ');
  return <span className={`ent-badge ${tone}`}>{text}</span>;
}
