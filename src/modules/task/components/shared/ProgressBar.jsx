import React from 'react';

export default function ProgressBar({
  value = 0,
  reportedValue = null,
  height = 7,
  showLabel = true,
  color = null,
}) {
  const safe = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const safeReported = reportedValue != null
    ? Math.max(safe, Math.min(100, Math.round(Number(reportedValue) || 0)))
    : null;
  const fillColor = color || (safe >= 100 ? '#16A34A' : safe >= 50 ? '#2563EB' : '#DC2626');

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 96 }}>
      <div
        className="cu-progress-bar"
        style={{ height, flex: 1, minWidth: 56, position: 'relative' }}
        role="progressbar"
        aria-valuenow={safe}
        aria-valuemin={0}
        aria-valuemax={100}
        title={
          safeReported != null && safeReported > safe
            ? `Approved: ${safe}% · Reported (pending review): ${safeReported}%`
            : `Approved Progress: ${safe}%`
        }
      >
        {safeReported != null && safeReported > safe && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              width: `${safeReported}%`,
              background: '#CBD5E1',
              borderRadius: 999,
            }}
          />
        )}
        <div
          className={`cu-progress-fill ${safe >= 100 ? 'done' : ''}`}
          style={{
            position: 'relative',
            width: `${safe}%`,
            background: fillColor,
            zIndex: 1,
          }}
        />
      </div>
      {showLabel && (
        <span style={{ fontSize: 12, fontWeight: 600, color: '#111827', minWidth: 34, textAlign: 'right' }}>
          {safe}%
        </span>
      )}
    </div>
  );
}
