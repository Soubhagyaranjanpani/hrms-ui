import React from 'react';

export function LoadingSkeleton({ rows = 4, height = 42 }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="cu-skeleton" style={{ height }} />
      ))}
    </div>
  );
}

export function EmptyState({ title = 'No records found', message = '', action = null, icon = null }) {
  return (
    <div
      className="cu-card"
      style={{
        textAlign: 'center',
        padding: '28px 18px',
        border: '1px dashed #CBD5E1',
        background: '#F8FAFC',
      }}
    >
      {icon && <div style={{ color: '#94A3B8', fontSize: 22, marginBottom: 8 }}>{icon}</div>}
      <div style={{ fontSize: 14, fontWeight: 600, color: '#0F172A', marginBottom: 4 }}>{title}</div>
      {message && <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: action ? 12 : 0 }}>{message}</div>}
      {action}
    </div>
  );
}

export function ErrorState({ message = 'Unable to load data', onRetry = null }) {
  return (
    <div className="cu-card" style={{ textAlign: 'center', padding: 24 }}>
      <div style={{ color: '#DC2626', fontWeight: 600, fontSize: 13.5, marginBottom: 10 }}>{message}</div>
      {typeof onRetry === 'function' && (
        <button type="button" className="cu-btn cu-btn-primary cu-btn-sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
