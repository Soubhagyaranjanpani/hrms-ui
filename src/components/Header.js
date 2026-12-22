import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaBell, FaBuilding } from 'react-icons/fa';
import { FiCheck, FiCheckCircle, FiLogOut, FiMenu } from 'react-icons/fi';
import { BASE_URL, getStoredJwtToken } from '../config/api.config';
import { TASK_UPDATED_EVENT, notifyTaskDataChanged } from '../Task/taskAccess';
import { taskApi } from '../modules/task/api/taskApi';

const formatTimeAgo = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString();
};

const formatNotificationType = (type) => {
  if (!type || typeof type !== 'string') return '';
  return type
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const Header = ({ user, onLogout, onMenuClick }) => {
  const [notifications, setNotifications] = useState([]);
  const [notificationCount, setNotificationCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [notificationsError, setNotificationsError] = useState('');
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const bellWrapRef = useRef(null);
  const requestSeqRef = useRef(0);
  const navigate = useNavigate();

  const loadNotifications = useCallback(async ({ showLoading = false } = {}) => {
    const seq = ++requestSeqRef.current;
    try {
      const token = getStoredJwtToken();
      if (!token) {
        if (seq === requestSeqRef.current) {
          setNotifications([]);
          setNotificationCount(0);
          setNotificationsError('');
        }
        return;
      }
      if (showLoading) setLoadingNotifications(true);
      setNotificationsError('');
      const res = await fetch(`${BASE_URL}/api/tasks/notifications?limit=20`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error(`Failed to load notifications (HTTP ${res.status})`);
      }
      const body = await res.json();
      if (seq !== requestSeqRef.current) return;
      const rawList = body?.response ?? body?.data ?? body;
      const list = Array.isArray(rawList)
        ? rawList.filter(Boolean)
        : Array.isArray(rawList?.notifications)
          ? rawList.notifications.filter(Boolean)
          : [];
      const count = Array.isArray(rawList)
        ? list.filter((n) => !n.isRead).length
        : Number(rawList?.unreadCount ?? list.filter((n) => !n.isRead).length);
      setNotifications(list);
      setNotificationCount(Number.isFinite(count) ? count : 0);
    } catch {
      if (showLoading && seq === requestSeqRef.current) {
        setNotificationsError('Unable to load notifications.');
      }
    } finally {
      if (showLoading && seq === requestSeqRef.current) {
        setLoadingNotifications(false);
      }
    }
  }, []);

  useEffect(() => {
    loadNotifications();
    const onChange = (e) => {
      if (e?.detail?.source === 'HeaderNotifications') return;
      loadNotifications();
    };
    window.addEventListener(TASK_UPDATED_EVENT, onChange);
    return () => window.removeEventListener(TASK_UPDATED_EVENT, onChange);
  }, [loadNotifications]);

  useEffect(() => {
    if (!notificationsOpen) return undefined;
    const handleOutsideClick = (event) => {
      if (bellWrapRef.current && !bellWrapRef.current.contains(event.target)) {
        setNotificationsOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [notificationsOpen]);

  const handleToggleNotifications = () => {
    setNotificationsOpen((prev) => {
      const next = !prev;
      if (next) {
        loadNotifications({ showLoading: notifications.length === 0 });
      }
      return next;
    });
  };

  const handleNotificationClick = async (notification) => {
    if (!notification) return;
    if (!notification.isRead && notification.id != null) {
      requestSeqRef.current += 1;
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notification.id ? { ...item, isRead: true } : item
        )
      );
      setNotificationCount((prev) => Math.max(0, prev - 1));
      try {
        await taskApi.markNotificationRead(notification.id);
        notifyTaskDataChanged('HeaderNotifications');
      } catch {
        // Re-sync from server on failure
        loadNotifications();
      }
    }
    setNotificationsOpen(false);
    if (notification.taskId != null) {
      navigate('/TaskDetail', { state: { taskId: notification.taskId } });
    }
  };

  const handleMarkOneRead = async (event, notification) => {
    event.stopPropagation();
    if (!notification || notification.isRead || notification.id == null) return;
    requestSeqRef.current += 1;
    setNotifications((prev) =>
      prev.map((item) =>
        item.id === notification.id ? { ...item, isRead: true } : item
      )
    );
    setNotificationCount((prev) => Math.max(0, prev - 1));
    try {
      await taskApi.markNotificationRead(notification.id);
      notifyTaskDataChanged('HeaderNotifications');
    } catch {
      loadNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    if (notificationCount <= 0 || markingAllRead) return;
    setMarkingAllRead(true);
    requestSeqRef.current += 1;
    try {
      await taskApi.markAllNotificationsRead();
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setNotificationCount(0);
      notifyTaskDataChanged('HeaderNotifications');
    } catch {
      loadNotifications();
    } finally {
      setMarkingAllRead(false);
    }
  };
  const PLACEHOLDER_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%234f46e5'/%3E%3Cstop offset='1' stop-color='%230f766e'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='80' height='80' fill='url(%23g)'/%3E%3Ctext x='40' y='50' font-family='Arial, sans-serif' font-size='30' font-weight='700' text-anchor='middle' fill='white'%3EU%3C/text%3E%3C/svg%3E";

  const avatarSrc = user?.avatar && typeof user.avatar === 'string'
    ? user.avatar
    : PLACEHOLDER_AVATAR;

  const getRoleClass = (role) => {
    if (!role) return 'app-header-role-default';
    const lowerRole = role.toLowerCase();
    if (lowerRole === 'admin') return 'app-header-role-admin';
    if (lowerRole === 'employee') return 'app-header-role-employee';
    if (lowerRole === 'manager') return 'app-header-role-manager';
    return 'app-header-role-default';
  };

  const handleProfileClick = () => {
    navigate('/profile');
  };

  return (
    <nav className="app-header">

      {/* LEFT */}
      <div className="app-header-left">
        <button
          className="app-header-menu-btn"
          onClick={onMenuClick}
          type="button"
          aria-label="Toggle sidebar"
          title="Toggle sidebar"
        >
          <FiMenu size={20} />
        </button>

        <div className="app-header-title-wrap">
          <FaBuilding size={18} className="app-header-title-icon" />
          <h1 className="app-header-title">
            ARI-HRMS • Human Resource Management System
          </h1>
        </div>
      </div>

      {/* RIGHT */}
      <div className="app-header-right">

        {/* Bell */}
        <div className="app-header-bell-wrap" ref={bellWrapRef}>
          <button
            type="button"
            className={`app-header-bell-btn${notificationsOpen ? ' active' : ''}`}
            aria-label="Task notifications"
            aria-haspopup="true"
            aria-expanded={notificationsOpen}
            onClick={handleToggleNotifications}
          >
            <FaBell size={18} />
            {notificationCount > 0 && (
              <span className="app-header-bell-badge">
                {notificationCount > 99 ? '99+' : notificationCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div className="app-header-notif-dropdown" role="dialog" aria-label="Notifications">
              <div className="app-header-notif-header">
                <div className="app-header-notif-title-wrap">
                  <span className="app-header-notif-title">Notifications</span>
                  {notificationCount > 0 && (
                    <span className="app-header-notif-count-pill">
                      {notificationCount} unread
                    </span>
                  )}
                </div>
                {notificationCount > 0 && (
                  <button
                    type="button"
                    className="app-header-notif-mark-all"
                    onClick={handleMarkAllRead}
                    disabled={markingAllRead}
                  >
                    <FiCheckCircle size={13} />
                    {markingAllRead ? 'Marking…' : 'Mark all read'}
                  </button>
                )}
              </div>

              <div className="app-header-notif-body">
                {loadingNotifications ? (
                  <div className="app-header-notif-state">Loading notifications…</div>
                ) : notificationsError ? (
                  <div className="app-header-notif-state app-header-notif-state-error">
                    <span>{notificationsError}</span>
                    <button
                      type="button"
                      className="app-header-notif-retry"
                      onClick={() => loadNotifications({ showLoading: true })}
                    >
                      Retry
                    </button>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="app-header-notif-state">No notifications yet.</div>
                ) : (
                  <ul className="app-header-notif-list">
                    {notifications.map((item, idx) => {
                      const isUnread = !item.isRead;
                      const typeLabel = formatNotificationType(item.notificationType);
                      const timeLabel = formatTimeAgo(item.createdAt);
                      return (
                        <li
                          key={item.id ?? `${item.taskId ?? 'n'}-${idx}`}
                          className={`app-header-notif-item${isUnread ? ' unread' : ''}`}
                          onClick={() => handleNotificationClick(item)}
                        >
                          <span className="app-header-notif-dot" aria-hidden="true" />
                          <div className="app-header-notif-content">
                            <div className="app-header-notif-item-top">
                              <span className="app-header-notif-item-title">
                                {item.title || typeLabel || 'Notification'}
                              </span>
                              {timeLabel && (
                                <span className="app-header-notif-time">{timeLabel}</span>
                              )}
                            </div>
                            {item.message && (
                              <div className="app-header-notif-message">{item.message}</div>
                            )}
                            {(typeLabel || isUnread) && (
                              <div className="app-header-notif-meta">
                                {typeLabel ? (
                                  <span className="app-header-notif-type">{typeLabel}</span>
                                ) : (
                                  <span />
                                )}
                                {isUnread && item.id != null && (
                                  <button
                                    type="button"
                                    className="app-header-notif-read-btn"
                                    title="Mark as read"
                                    aria-label="Mark notification as read"
                                    onClick={(e) => handleMarkOneRead(e, item)}
                                  >
                                    <FiCheck size={14} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* USER */}
        <div className="dropdown">
          <div
            className="d-flex align-items-center gap-2 app-header-user-trigger"
            data-bs-toggle="dropdown"
          >
            <div className="app-header-user-avatar">
              <img
                src={avatarSrc}
                alt="User profile"
                className="app-header-user-avatar-img"
                onError={(e) => {
                  e.currentTarget.src = PLACEHOLDER_AVATAR;
                }}
              />
            </div>

            <div className="app-header-user-meta">
              <div className="app-header-user-name">
                {user?.name || 'User'}
              </div>
              <div className={`app-header-user-role ${getRoleClass(user?.role)}`}>
                {user?.role || 'Employee'}
              </div>
            </div>
          </div>

          {/* DROPDOWN */}
          <ul className="dropdown-menu dropdown-menu-end app-header-dropdown-menu">
            <li>
              <button type="button" className="dropdown-item app-header-dropdown-btn" onClick={handleProfileClick}>
                👤 Profile
              </button>
            </li>

            <li><hr className="dropdown-divider" /></li>

            {/* ✅ ONLY CHANGE → Logout Icon */}
            <li>
              <button type="button" className="dropdown-item d-flex align-items-center gap-2 app-header-dropdown-btn" onClick={onLogout}>
                <FiLogOut size={16} />
                Logout
              </button>
            </li>
          </ul>
        </div>

      </div>
    </nav>
  );
};

export default Header;