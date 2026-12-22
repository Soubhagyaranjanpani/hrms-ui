import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import DailyWorkDashboard from './DailyWorkDashboard';
import { toast } from '../components/Toast';
import { formatDate } from './DailyWorkCalendar';
import * as taskScope from './taskScope';

jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ state: null }),
}), { virtual: true });

jest.mock('../components/Toast', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
    info: jest.fn(),
  },
}));

const okJson = (payload) =>
  Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(payload),
    text: () => Promise.resolve(JSON.stringify(payload)),
  });

describe('DailyWorkDashboard report deletion & backend sync', () => {
  const todayStr = formatDate(new Date());

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('jwtToken', 'tok');
    global.fetch = jest.fn();
    jest.spyOn(taskScope, 'fetchScopedEmployeesPool').mockResolvedValue({
      loaded: true,
      departments: [],
      rawEmployees: [{ id: 2, name: 'Alice Dev', roleName: 'EMPLOYEE' }, { id: 3, name: 'Bob QA', roleName: 'EMPLOYEE' }],
      scopedEmployees: [{ id: 2, name: 'Alice Dev', roleName: 'EMPLOYEE' }, { id: 3, name: 'Bob QA', roleName: 'EMPLOYEE' }],
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Admin can select reports, bulk delete, and delete all via backend APIs (never removing only in React state)', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    const adminUser = { id: 1, email: 'admin@test.com', firstName: 'Admin', lastName: 'User', roleName: 'ADMIN' };
    localStorage.setItem('userData', JSON.stringify(adminUser));

    let currentReports = [
      { id: 101, taskId: 1, taskTitle: 'Task One', employeeId: 2, employeeName: 'Alice Dev', submissionDate: todayStr, status: 'SUBMITTED', progressPercent: 40, hoursSpent: 3 },
      { id: 102, taskId: 1, taskTitle: 'Task One', employeeId: 2, employeeName: 'Alice Dev', submissionDate: todayStr, status: 'APPROVED', progressPercent: 70, hoursSpent: 4 },
      { id: 103, taskId: 2, taskTitle: 'Task Two', employeeId: 3, employeeName: 'Bob QA', submissionDate: todayStr, status: 'SUBMITTED', progressPercent: 50, hoursSpent: 2 },
    ];

    global.fetch.mockImplementation((url, opts = {}) => {
      if (url.includes('/api/tasks/submissions/bulk-delete') && opts.method === 'POST') {
        const body = JSON.parse(opts.body);
        currentReports = currentReports.filter((r) => !body.submissionIds.includes(r.id));
        return okJson({
          status: 200,
          response: { success: true, message: `${body.submissionIds.length} reports deleted`, deletedCount: body.submissionIds.length, deletedIds: body.submissionIds },
        });
      }
      if (url.includes('/api/tasks/submissions/all') && opts.method === 'DELETE') {
        const count = currentReports.length;
        const ids = currentReports.map((r) => r.id);
        currentReports = [];
        return okJson({
          status: 200,
          response: { success: true, message: `${count} reports deleted`, deletedCount: count, deletedIds: ids },
        });
      }
      if (url.includes('/api/tasks/submissions/authorized')) {
        return okJson({ status: 200, response: currentReports });
      }
      if (url.includes('/api/tasks/1/submissions')) {
        return okJson({ status: 200, response: currentReports.filter((r) => r.taskId === 1) });
      }
      if (url.includes('/api/tasks/2/submissions')) {
        return okJson({ status: 200, response: currentReports.filter((r) => r.taskId === 2) });
      }
      if (url.includes('/api/tasks')) {
        return okJson({
          status: 200,
          response: [
            { id: 1, title: 'Task One', status: 'IN_PROGRESS', assignedToId: 2, assignedById: 1 },
            { id: 2, title: 'Task Two', status: 'IN_PROGRESS', assignedToId: 3, assignedById: 1 },
          ],
        });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<DailyWorkDashboard user={adminUser} />);

    // Open Daily Reports tab
    const reportsTab = await screen.findByRole('button', { name: /Daily Reports \(3\)/i });
    fireEvent.click(reportsTab);

    // Select 2 reports
    fireEvent.click(screen.getByLabelText('Select report 101'));
    fireEvent.click(screen.getByLabelText('Select report 103'));

    fireEvent.click(screen.getByRole('button', { name: /Delete Selected \(2\)/i }));
    expect(screen.getByRole('dialog', { name: /Confirm Permanent Report Deletion/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Delete Permanently/i }));

    await waitFor(() => {
      const bulkCall = global.fetch.mock.calls.find(([u]) => u.includes('/api/tasks/submissions/bulk-delete'));
      expect(bulkCall).toBeTruthy();
      expect(JSON.parse(bulkCall[1].body).submissionIds).toEqual([101, 103]);
    });

    // Reloaded from backend: only 1 report remains
    expect(await screen.findByRole('button', { name: /Daily Reports \(1\)/i })).toBeInTheDocument();

    // Now click Delete All (1)
    fireEvent.click(screen.getByRole('button', { name: /Delete All \(1\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Delete Permanently/i }));

    await waitFor(() => {
      const allCall = global.fetch.mock.calls.find(([u, o]) => u.includes('/api/tasks/submissions/all') && o?.method === 'DELETE');
      expect(allCall).toBeTruthy();
    });

    expect(await screen.findByRole('button', { name: /Daily Reports \(0\)/i })).toBeInTheDocument();
  });

  test('Keeps reports visible and shows error when backend deletion fails', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    const adminUser = { id: 1, email: 'admin@test.com', firstName: 'Admin', lastName: 'User', roleName: 'ADMIN' };
    localStorage.setItem('userData', JSON.stringify(adminUser));

    global.fetch.mockImplementation((url, opts = {}) => {
      if (url.includes('/api/tasks/submissions/101') && opts.method === 'DELETE') {
        return Promise.resolve({
          ok: false,
          status: 403,
          json: () => Promise.resolve({ status: 403, message: 'Forbidden' }),
          text: () => Promise.resolve(JSON.stringify({ status: 403, message: 'Forbidden' })),
        });
      }
      if (url.includes('/api/tasks/submissions/authorized')) {
        return okJson({
          status: 200,
          response: [{ id: 101, taskId: 1, taskTitle: 'Task One', employeeId: 2, employeeName: 'Alice Dev', submissionDate: todayStr, status: 'SUBMITTED', progressPercent: 40, hoursSpent: 3 }],
        });
      }
      if (url.includes('/api/tasks/1/submissions')) {
        return okJson({
          status: 200,
          response: [{ id: 101, taskId: 1, taskTitle: 'Task One', employeeId: 2, employeeName: 'Alice Dev', submissionDate: todayStr, status: 'SUBMITTED', progressPercent: 40, hoursSpent: 3 }],
        });
      }
      if (url.includes('/api/tasks')) {
        return okJson({ status: 200, response: [{ id: 1, title: 'Task One', status: 'IN_PROGRESS', assignedToId: 2, assignedById: 1 }] });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<DailyWorkDashboard user={adminUser} />);
    fireEvent.click(await screen.findByRole('button', { name: /Daily Reports \(1\)/i }));

    fireEvent.click(screen.getByLabelText('Delete report 101'));
    fireEvent.click(screen.getByRole('button', { name: /Delete Permanently/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Delete Failed', expect.stringContaining('403'));
    });

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    // Report must still remain visible in UI
    expect(screen.getByRole('button', { name: /Daily Reports \(1\)/i })).toBeInTheDocument();
  });

  test('HR role cannot see report delete buttons or selection checkboxes', async () => {
    localStorage.setItem('roleName', 'HR');
    const hrUser = { id: 9, email: 'hr@test.com', firstName: 'Helen', lastName: 'HR', roleName: 'HR' };
    localStorage.setItem('userData', JSON.stringify(hrUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/submissions/authorized')) {
        return okJson({
          status: 200,
          response: [{ id: 101, taskId: 1, taskTitle: 'Task One', employeeId: 2, employeeName: 'Alice Dev', submissionDate: todayStr, status: 'SUBMITTED', progressPercent: 40, hoursSpent: 3 }],
        });
      }
      if (url.includes('/api/tasks/1/submissions')) {
        return okJson({
          status: 200,
          response: [{ id: 101, taskId: 1, taskTitle: 'Task One', employeeId: 2, employeeName: 'Alice Dev', submissionDate: todayStr, status: 'SUBMITTED', progressPercent: 40, hoursSpent: 3 }],
        });
      }
      if (url.includes('/api/tasks')) {
        return okJson({ status: 200, response: [{ id: 1, title: 'Task One', status: 'IN_PROGRESS', assignedToId: 2, assignedById: 1 }] });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<DailyWorkDashboard user={hrUser} />);
    fireEvent.click(await screen.findByRole('button', { name: /Daily Reports \(1\)/i }));

    expect(screen.queryByLabelText('Select report 101')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Delete report 101')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete All/i })).not.toBeInTheDocument();
  });

  test('Does not show success toast when backend returns deletedCount 0 or success false', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    const adminUser = { id: 1, email: 'admin@test.com', firstName: 'Admin', lastName: 'User', roleName: 'ADMIN' };
    localStorage.setItem('userData', JSON.stringify(adminUser));

    global.fetch.mockImplementation((url, opts = {}) => {
      if (url.includes('/api/tasks/submissions/101') && opts.method === 'DELETE') {
        return okJson({
          status: 200,
          response: { success: false, message: 'Database delete blocked by constraint', deletedCount: 0, deletedIds: [] },
        });
      }
      if (url.includes('/api/tasks/submissions/authorized')) {
        return okJson({
          status: 200,
          response: [{ id: 101, taskId: 1, taskTitle: 'Task One', employeeId: 2, employeeName: 'Alice Dev', submissionDate: todayStr, status: 'SUBMITTED', progressPercent: 40, hoursSpent: 3 }],
        });
      }
      if (url.includes('/api/tasks')) {
        return okJson({ status: 200, response: [{ id: 1, title: 'Task One', status: 'IN_PROGRESS', assignedToId: 2, assignedById: 1 }] });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<DailyWorkDashboard user={adminUser} />);
    fireEvent.click(await screen.findByRole('button', { name: /Daily Reports \(1\)/i }));

    fireEvent.click(screen.getByLabelText('Delete report 101'));
    fireEvent.click(screen.getByRole('button', { name: /Delete Permanently/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Delete Failed', expect.stringContaining('Database delete blocked'));
    });
    expect(toast.success).not.toHaveBeenCalled();
  });
});
