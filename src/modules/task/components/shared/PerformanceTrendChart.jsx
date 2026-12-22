import React, { useMemo } from 'react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from 'chart.js';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

export default function PerformanceTrendChart({ monthlyTrend = [], title = 'Performance Trend Over Time' }) {
  const hasAnyPoints = useMemo(
    () => Array.isArray(monthlyTrend) && monthlyTrend.some((m) => (m.eligibleTasks || 0) > 0 || (m.reportsSubmitted || 0) > 0),
    [monthlyTrend]
  );

  const chartData = useMemo(() => ({
    labels: (monthlyTrend || []).map((m) => m.label || m.yearMonth),
    datasets: [
      {
        label: 'Completion Rate %',
        data: (monthlyTrend || []).map((m) => m.completionRate),
        borderColor: '#DC2626',
        backgroundColor: 'rgba(220, 38, 38, 0.12)',
        tension: 0.3,
        spanGaps: true,
        pointRadius: 3.5,
      },
      {
        label: 'Avg Approved Progress %',
        data: (monthlyTrend || []).map((m) => m.avgApprovedProgress),
        borderColor: '#2563EB',
        backgroundColor: 'rgba(37, 99, 235, 0.12)',
        tension: 0.3,
        spanGaps: true,
        pointRadius: 3.5,
      },
      {
        label: 'On-Time Delivery %',
        data: (monthlyTrend || []).map((m) => m.onTimeDeliveryRate),
        borderColor: '#16A34A',
        backgroundColor: 'rgba(22, 163, 74, 0.12)',
        tension: 0.3,
        spanGaps: true,
        pointRadius: 3.5,
      },
    ],
  }), [monthlyTrend]);

  return (
    <div className="cu-card" style={{ marginBottom: 14 }}>
      <div className="cu-card-header">
        <h3 className="cu-card-title">{title}</h3>
        <span style={{ fontSize: 12, color: '#64748B' }}>
          {monthlyTrend.length} month{monthlyTrend.length === 1 ? '' : 's'}
        </span>
      </div>

      {!hasAnyPoints ? (
        <div style={{ fontSize: 12.5, color: '#64748B', padding: '18px 0', textAlign: 'center' }}>
          No monthly performance activity recorded yet for this scope.
        </div>
      ) : (
        <div style={{ height: 210 }}>
          <Line
            data={chartData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { position: 'top', align: 'end', labels: { boxWidth: 9, usePointStyle: true, font: { size: 11 } } },
                tooltip: {
                  backgroundColor: '#0F172A',
                  padding: 9,
                  cornerRadius: 8,
                },
              },
              scales: {
                x: { grid: { display: false }, ticks: { font: { size: 11 } } },
                y: {
                  beginAtZero: true,
                  max: 100,
                  grid: { color: '#F1F5F9' },
                  ticks: { callback: (v) => `${v}%`, font: { size: 11 } },
                },
              },
            }}
          />
        </div>
      )}
    </div>
  );
}
