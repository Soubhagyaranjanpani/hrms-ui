import React from 'react';

export default function CircularProgressIndicator({
  value = null,
  size = 64,
  strokeWidth = 6,
  label = '',
  sublabel = '',
  color = null,
}) {
  const hasVal = value !== null && value !== undefined && !Number.isNaN(Number(value));
  const clamped = hasVal ? Math.max(0, Math.min(100, Number(value))) : 0;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);
  const stroke = !hasVal
    ? '#CBD5E1'
    : color || (clamped >= 75 ? '#16A34A' : clamped >= 50 ? '#2563EB' : '#DC2626');

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#E5E7EB"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: size >= 60 ? 13 : 11,
            fontWeight: 700,
            color: '#111827',
          }}
        >
          {hasVal ? `${Math.round(clamped)}%` : '—'}
        </div>
      </div>
      {(label || sublabel) && (
        <div style={{ minWidth: 0 }}>
          {label && <div style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{label}</div>}
          {sublabel && <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>{sublabel}</div>}
        </div>
      )}
    </div>
  );
}
