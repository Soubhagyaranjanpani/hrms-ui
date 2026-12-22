import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Header from './Header';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}), { virtual: true });

jest.mock('../config/api.config', () => ({
  BASE_URL: 'http://localhost:8080',
  getStoredJwtToken: () => 'test-token',
  getAuthHeaders: () => ({ Authorization: 'Bearer test-token' }),
  API_ENDPOINTS: {},
  extractArray: (x) => (Array.isArray(x) ? x : []),
}));

const mockMarkRead = jest.fn(() => Promise.resolve('Notification marked read'));
const mockMarkAllRead = jest.fn(() => Promise.resolve('2 notification(s) marked read'));

jest.mock('../modules/task/api/taskApi', () => ({
  taskApi: {
    markNotificationRead: (...args) => mockMarkRead(...args),
    markAllNotificationsRead: (...args) => mockMarkAllRead(...args),
  },
}));

describe('Header notifications dropdown', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 200,
        response: [
          {
            id: 101,
            taskId: 55,
            notificationType: 'TASK_ASSIGNED',
            title: 'New task assigned',
            message: 'You were assigned Q4 audit.',
            isRead: false,
            createdAt: new Date().toISOString(),
          },
          {
            id: 102,
            taskId: 56,
            notificationType: 'TASK_COMMENT',
            title: 'New comment',
            message: 'Manager commented on your task.',
            isRead: true,
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  test('opens notification dropdown on bell click without navigating to TaskDashboard', async () => {
    render(<Header user={{ name: 'Alice', role: 'Employee' }} onLogout={jest.fn()} onMenuClick={jest.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Task notifications' }));

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByText('New task assigned')).toBeInTheDocument();
    expect(screen.getByText('You were assigned Q4 audit.')).toBeInTheDocument();
    expect(screen.getByText('Task Assigned')).toBeInTheDocument();
  });

  test('clicking an unread notification marks it read and navigates to its task', async () => {
    render(<Header user={{ name: 'Alice', role: 'Employee' }} onLogout={jest.fn()} onMenuClick={jest.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Task notifications' }));
    fireEvent.click(screen.getByText('New task assigned'));

    await waitFor(() => {
      expect(mockMarkRead).toHaveBeenCalledWith(101);
      expect(mockNavigate).toHaveBeenCalledWith('/TaskDetail', { state: { taskId: 55 } });
    });
  });

  test('mark all read clears the unread badge', async () => {
    render(<Header user={{ name: 'Alice', role: 'Employee' }} onLogout={jest.fn()} onMenuClick={jest.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Task notifications' }));
    fireEvent.click(screen.getByRole('button', { name: /Mark all read/i }));

    await waitFor(() => {
      expect(mockMarkAllRead).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('1 unread')).not.toBeInTheDocument();
    });
  });
});
