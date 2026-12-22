import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaClock, FaCalendarAlt, FaTasks, FaChevronRight } from 'react-icons/fa';
import { API_ENDPOINTS, STORAGE_KEYS } from '../config/api.config';
import '../styles/modulesUnified.css';

const safeUnwrap = (json) => json?.response ?? json?.data ?? json;

const mapAvailabilityPill = (elig) => {
  if (!elig || typeof elig.eligible !== 'boolean') {
    return { label: 'Check Status', tone: 'neutral', sub: 'Open attendance hub' };
  }
  const st = String(elig.status || '').toUpperCase();
  if (st === 'ON_LEAVE') {
    return {
      label: 'On Leave',
      tone: 'danger',
      sub: elig.nextWorkingDate ? `Next: ${elig.nextWorkingDate}` : 'Approved leave today',
    };
  }
  if (st === 'HALF_DAY_LEAVE') {
    return {
      label: 'Half-Day Leave',
      tone: 'warn',
      sub: elig.availableWorkingHours != null ? `${elig.availableWorkingHours}h available` : 'Partial shift today',
    };
  }
  if (st === 'HOLIDAY') {
    return { label: 'Holiday', tone: 'neutral', sub: 'No check-in required' };
  }
  if (st === 'WEEKLY_OFF') {
    return { label: 'Weekly Off', tone: 'neutral', sub: 'Configured off day' };
  }
  if (st === 'PENDING_LEAVE') {
    return { label: 'Pending Leave', tone: 'warn', sub: 'Normal check-in allowed' };
  }
  if (!elig.eligible) {
    return { label: 'Restricted', tone: 'danger', sub: elig.message || 'Check-in unavailable' };
  }
  return {
    label: 'Available',
    tone: 'ok',
    sub: elig.availableWorkingHours != null ? `${elig.availableWorkingHours}h shift ready` : 'Eligible for check-in',
  };
};

const mapLeavePill = (elig) => {
  if (!elig || !elig.status) {
    return { label: 'Manage', tone: 'neutral', sub: 'Balances & requests' };
  }
  const st = String(elig.status).toUpperCase();
  if (st === 'ON_LEAVE') {
    return { label: 'Approved Leave', tone: 'danger', sub: 'Active today' };
  }
  if (st === 'HALF_DAY_LEAVE') {
    return { label: 'Half-Day', tone: 'warn', sub: elig.halfDaySession || 'Approved session' };
  }
  if (st === 'PENDING_LEAVE') {
    return { label: 'Pending', tone: 'warn', sub: 'Awaiting approval' };
  }
  return { label: 'No Leave', tone: 'ok', sub: 'Clear schedule today' };
};

export default function WorkdayHubStrip({ activeModule = '' }) {
  const navigate = useNavigate();
  const [eligibility, setEligibility] = useState(null);
  const [pendingExtCount, setPendingExtCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    const token = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
    if (!token || typeof fetch !== 'function') {
      return undefined;
    }

    const headers = { Authorization: `Bearer ${token}` };

    const loadEligibility = async () => {
      try {
        if (!API_ENDPOINTS.CHECK_IN_ELIGIBILITY) return;
        const res = await fetch(API_ENDPOINTS.CHECK_IN_ELIGIBILITY, { headers });
        if (!res || !res.ok) return;
        const json = await res.json();
        const data = safeUnwrap(json);
        if (mounted && data && typeof data.eligible === 'boolean') {
          setEligibility(data);
        }
      } catch {
        // Silent graceful fallback
      }
    };

    const loadPendingExtensions = async () => {
      try {
        if (!API_ENDPOINTS.GET_PENDING_DEADLINE_EXTENSIONS) return;
        const res = await fetch(API_ENDPOINTS.GET_PENDING_DEADLINE_EXTENSIONS, { headers });
        if (!res || !res.ok) return;
        const json = await res.json();
        const list = safeUnwrap(json);
        if (mounted && Array.isArray(list)) {
          setPendingExtCount(list.length);
        }
      } catch {
        // Silent graceful fallback
      }
    };

    Promise.allSettled([loadEligibility(), loadPendingExtensions()]);
    return () => {
      mounted = false;
    };
  }, []);

  const att = mapAvailabilityPill(eligibility);
  const leave = mapLeavePill(eligibility);
  const taskPill =
    pendingExtCount > 0
      ? { label: `${pendingExtCount} Extension${pendingExtCount > 1 ? 's' : ''}`, tone: 'warn', sub: 'Leave-task conflict review' }
      : { label: 'Synced', tone: 'ok', sub: 'View workspace & reports' };

  const cards = [
    {
      key: 'attendance',
      label: 'Attendance',
      title: 'Today’s Shift',
      sub: att.sub,
      pill: att,
      route: '/attendance-dashboard',
      icon: <FaClock />,
    },
    {
      key: 'leave',
      label: 'Leave',
      title: 'Availability',
      sub: leave.sub,
      pill: leave,
      route: '/LeaveDashboard',
      icon: <FaCalendarAlt />,
    },
    {
      key: 'task',
      label: 'Tasks',
      title: 'Work & Deadlines',
      sub: taskPill.sub,
      pill: taskPill,
      route: '/tasks',
      icon: <FaTasks />,
    },
  ];

  return (
    <nav className="whs-wrap" aria-label="Connected workday modules">
      {cards.map((c) => {
        const isActive = activeModule === c.key;
        return (
          <button
            key={c.key}
            type="button"
            className={`whs-card${isActive ? ' is-active' : ''}`}
            onClick={() => navigate(c.route)}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="whs-left">
              <span className={`whs-icon ${c.key}`} aria-hidden="true">
                {c.icon}
              </span>
              <span className="whs-meta">
                <span className="whs-label">{c.label}</span>
                <span className="whs-title">{c.title}</span>
                <span className="whs-sub">{c.sub}</span>
              </span>
            </span>
            <span className="whs-right">
              <span className={`whs-pill ${c.pill.tone}`}>{c.pill.label}</span>
              <FaChevronRight className="whs-arrow" aria-hidden="true" />
            </span>
          </button>
        );
      })}
    </nav>
  );
}
