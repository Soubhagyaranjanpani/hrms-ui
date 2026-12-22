import React, { useEffect, useState } from 'react';

const formatHms = (totalSeconds) => {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
};

const parseTodayTimeToMs = (timeStr) => {
  if (!timeStr) return null;
  const parts = String(timeStr).trim().split(':');
  if (parts.length < 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const s = parts.length >= 3 ? parseInt(parts[2], 10) : 0;
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const d = new Date();
  d.setHours(h, m, Number.isNaN(s) ? 0 : s, 0);
  return d.getTime();
};

/**
 * Isolated 1-second live clock + elapsed working-hours progress bar.
 * Updating local state inside this component keeps the rest of the
 * AttendanceDashboard from re-rendering every second.
 */
export default function LiveAttendanceClock({
  checkIn = null,
  checkOut = null,
  workingHours = 0,
  requiredHours = 8,
  formatTime,
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const isActive = Boolean(checkIn && !checkOut);
  const checkInMs = isActive ? parseTodayTimeToMs(checkIn) : null;
  const liveWorkedSeconds = isActive && checkInMs
    ? Math.max(0, (now.getTime() - checkInMs) / 1000)
    : Number(workingHours || 0) * 3600;

  const targetSeconds = Math.max(1, Number(requiredHours || 8) * 3600);
  const remainingSeconds = Math.max(0, targetSeconds - liveWorkedSeconds);
  const pct = Math.min(100, Math.round((liveWorkedSeconds / targetSeconds) * 100));

  const workedLabel = liveWorkedSeconds > 0 ? formatHms(liveWorkedSeconds) : '--';
  const remainingLabel = checkOut
    ? (remainingSeconds > 0 ? `${formatHms(remainingSeconds)} short` : 'Target met')
    : formatHms(remainingSeconds);

  return (
    <div className="att-clock-block">
      <div className="att-clock-hero">
        <div className="att-clock-time" aria-label="Current time">
          {now.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
          })}
        </div>
        <div className="att-clock-date">
          {now.toLocaleDateString('en-US', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </div>
      </div>

      <div className="att-time-grid">
        <div className="att-time-cell">
          <div className="att-time-label">Check In</div>
          <div className="att-time-value">{checkIn ? formatTime(checkIn) : '--:--'}</div>
        </div>
        <div className="att-time-cell">
          <div className="att-time-label">Check Out</div>
          <div className="att-time-value">{checkOut ? formatTime(checkOut) : '--:--'}</div>
        </div>
        <div className="att-time-cell">
          <div className="att-time-label">Working Hours</div>
          <div className="att-time-value">{workedLabel}</div>
        </div>
      </div>

      <div className="att-progress-wrap" aria-label="Working hours progress">
        <div className="att-progress-meta">
          <span>
            Worked: <strong>{liveWorkedSeconds > 0 ? formatHms(liveWorkedSeconds) : '00h 00m'}</strong>
          </span>
          <span>
            Remaining: <strong>{remainingLabel}</strong>
          </span>
        </div>
        <div className="att-progress-track">
          <div className="att-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}
