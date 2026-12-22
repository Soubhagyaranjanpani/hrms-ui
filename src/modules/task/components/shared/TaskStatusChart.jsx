import React, { useMemo } from 'react';
import { Bar } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { STATUS_META_MAP } from '../../utils/taskUiHelpers';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

export default function TaskStatusChart({
  statusBreakdown = {},
  dailyTrend = [],
  onSelectStatus = null,
}) {
  const entries = useMemo(() => {
    return Object.entries(statusBreakdown || {})
      .filter(([, cnt]) => Number(cnt) > 0)
      .map(([key, cnt]) => ({
        key,
        count: Number(cnt),
        meta: STATUS_META_MAP[key] || { label: key.replace(/_/g, ' '), color: '#475569', bg: '#F1F5F9' },
      }));
  }, [statusBreakdown]);

  const total = entries.reduce((s, e) => s + e.count, 0);

  const trendData = useMemo(() => ({
    labels: (dailyTrend || []).map((d) => (d.date ? String(d.date).slice(5) : '')),
    datasets: [
      {
        label: 'Submitted Reports',
        data: (dailyTrend || []).map((d) => d.submissions || 0),
        backgroundColor: '#6366F1',
        borderRadius: 4,
      },
      {
        label: 'Approved Reports',
        data: (dailyTrend || []).map((d) => d.approved || 0),
        backgroundColor: '#16A34A',
        borderRadius: 4,
      },
    ],
  }), [dailyTrend]);

  return (
    <div className="cu-dash-widgets" style={{ marginBottom: 14 }}>
      <div className="cu-card">
        <div className="cu-card-header">
          <h3 className="cu-card-title">Status Distribution</h3>
          <span style={{ fontSize: 12, color: '#64748B' }}>{total} task{total === 1 ? '' : 's'}</span>
        </div>

        {total === 0 ? (
          <div style={{ fontSize: 12.5, color: '#64748B', padding: '14px 0' }}>
            No tasks match the current filters.
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', background: '#F1F5F9', marginBottom: 12 }}>
              {entries.map((e) => (
                <div
                  key={e.key}
                  title={`${e.meta.label}: ${e.count}`}
                  style={{
                    width: `${(e.count * 100) / total}%`,
                    background: e.meta.color,
                  }}
                />
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {entries.map((e) => (
                <button
                  key={e.key}
                  type="button"
                  onClick={() => onSelectStatus && onSelectStatus(e.key)}
                  style={{
                    border: '1px solid #E5E7EB',
                    background: '#FFFFFF',
                    borderRadius: 999,
                    padding: '4px 10px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    cursor: onSelectStatus ? 'pointer' : 'default',
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: e.meta.color }} />
                  <span style={{ color: '#475569' }}>{e.meta.label}</span>
                  <strong style={{ color: '#111827' }}>{e.count}</strong>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="cu-card">
        <div className="cu-card-header">
          <h3 className="cu-card-title">Daily Reports vs Approvals</h3>
          <span style={{ fontSize: 12, color: '#64748B' }}>{dailyTrend.length} day window</span>
        </div>
        {!dailyTrend.length ? (
          <div style={{ fontSize: 12.5, color: '#64748B', padding: '14px 0' }}>
            No report activity in selected period.
          </div>
        ) : (
          <div style={{ height: 150 }}>
            <Bar
              data={trendData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'top', align: 'end', labels: { boxWidth: 8, usePointStyle: true, font: { size: 11 } } },
                },
                scales: {
                  x: { grid: { display: false }, ticks: { font: { size: 10.5 } } },
                  y: { beginAtZero: true, ticks: { precision: 0, font: { size: 10.5 } }, grid: { color: '#F1F5F9' } },
                },
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
