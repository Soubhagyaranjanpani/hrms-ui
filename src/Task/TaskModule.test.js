import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import CreateTask from './CreateTask';
import TaskList from './TaskList';
import TaskDashboard from './TaskDashboard';
import * as taskScope from './taskScope';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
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

describe('Task Leave Availability & Overlap Blocking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('roleName', 'MANAGER');
    localStorage.setItem('jwtToken', 'tok');
    global.fetch = jest.fn();

    jest.spyOn(taskScope, 'getStoredUser').mockReturnValue({
      id: 2,
      email: 'mgr@test.com',
      firstName: 'Alex',
      lastName: 'Manager',
      roleName: 'MANAGER',
    });
    jest.spyOn(taskScope, 'fetchScopedEmployeesPool').mockResolvedValue({
      scopedEmployees: [],
      referenceEmployees: [],
    });
    jest.spyOn(taskScope, 'scopeEmployeesForRole').mockImplementation((list) => list || []);
    jest.spyOn(taskScope, 'scopeTasksForCurrentUser').mockImplementation((tasks) => tasks || []);
    jest.spyOn(taskScope, 'flattenUniqueTasks').mockImplementation((tasks) => tasks || []);
    jest.spyOn(taskScope, 'canUserEditTask').mockReturnValue(true);
    jest.spyOn(taskScope, 'hydrateMissingSubtasks').mockImplementation((tasks) => Promise.resolve(tasks || []));
  });

  const okJson = (payload) =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(payload),
      text: () => Promise.resolve(JSON.stringify(payload)),
    });

  test('CreateTask marks employees on leave today, shows 2-day overlap banner, and disables submit', async () => {
    global.fetch.mockImplementation((url) => {
      if (url.includes('/branches/list')) {
        return okJson([{ id: 10, name: 'HQ' }]);
      }
      if (url.includes('/departments/list')) {
        return okJson([{ id: 100, name: 'Engineering', branchId: 10 }]);
      }
      if (url.includes('/api/tasks/assignees')) {
        return okJson([
          {
            departmentId: 100,
            departmentName: 'Engineering',
            employees: [
              { id: 10, name: 'Priya Dev', roleName: 'EMPLOYEE', departmentId: 100, branchId: 10 },
            ],
          },
        ]);
      }
      if (url.includes('/api/leaves/availability') && url.includes('employeeId=10')) {
        return okJson({
          status: 200,
          response: [
            {
              leaveId: 51,
              employeeId: 10,
              employeeName: 'Priya Dev',
              summaryLabel: '2 days on approved leave: 15–16 Dec.',
            },
          ],
        });
      }
      if (url.includes('/api/leaves/availability')) {
        return okJson({
          status: 200,
          response: [{ employeeId: 10, employeeName: 'Priya Dev', summaryLabel: 'On leave today' }],
        });
      }
      return okJson([]);
    });

    render(<CreateTask />);

    await screen.findByText('HQ');

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '10' } });
    fireEvent.change(selects[1], { target: { value: '100' } });

    await screen.findByText(/Priya Dev.*On leave today/i);

    fireEvent.change(selects[2], { target: { value: '10' } });
    expect(screen.getByText('On leave today')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Start Date/i), { target: { value: '2026-12-14' } });
    fireEvent.change(screen.getByLabelText(/Deadline/i), { target: { value: '2026-12-18' } });

    await screen.findByText('2 days on approved leave: 15–16 Dec.');

    const submitBtn = screen.getByRole('button', { name: /Create Task/i });
    expect(submitBtn).toBeDisabled();
  });

  test('TaskList displays overlap badge on existing active tasks when leave is approved afterward', async () => {
    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks')) {
        return okJson({
          status: 200,
          response: [
            {
              id: 401,
              title: 'Release Checklist',
              assignedTo: 'Priya Dev',
              assignedToId: 10,
              assignedBy: 'Alex Manager',
              branchName: 'HQ',
              department: 'Engineering',
              priority: 'HIGH',
              status: 'IN_PROGRESS',
              progress: 25,
              startDate: '2026-12-14T00:00:00',
              dueDate: '2026-12-18T00:00:00',
              hasApprovedLeaveOverlap: true,
              approvedLeaveOverlapSummary: '2 days on approved leave: 15–16 Dec.',
            },
          ],
        });
      }
      return okJson([]);
    });

    render(<TaskList />);

    expect(await screen.findByText('Release Checklist')).toBeInTheDocument();
    expect(screen.getByText('2 days on approved leave: 15–16 Dec.')).toBeInTheDocument();
  });

  test('TaskDashboard renders 4x2 KPI grid, filters & highlights on KPI card click, and paginates 7-column task table at 5/page', async () => {
    const tasks = Array.from({ length: 7 }, (_, i) => ({
      id: 500 + i,
      title: `Task Item ${i + 1}`,
      assignedTo: i === 0 ? 'Priya Dev' : 'Kiran QA',
      assignedToId: i === 0 ? 10 : 11,
      assignedBy: 'Alex Manager',
      priority: i === 0 ? 'HIGH' : 'MEDIUM',
      status: i < 2 ? 'PENDING_APPROVAL' : 'IN_PROGRESS',
      progress: i * 10,
      dueDate: '2026-12-20T00:00:00',
    }));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks')) {
        return okJson({ status: 200, response: tasks });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<TaskDashboard />);

    // 8 KPI cards in 4x2 grid
    expect((await screen.findAllByText('Total Tasks')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pending Tasks').length).toBeGreaterThan(0);
    expect(screen.getAllByText('In Progress').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Subtasks').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Daily Submissions').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pending Reviews').length).toBeGreaterThan(0);

    // 5 rows on page 1
    expect(screen.getByText('Task Item 1')).toBeInTheDocument();
    expect(screen.getByText('Task Item 5')).toBeInTheDocument();
    expect(screen.queryByText('Task Item 6')).not.toBeInTheDocument();

    // Clicking Pending Tasks KPI card filters down to Pending rows
    const pendingKpiCard = screen.getAllByText('Pending Tasks').find((el) => el.closest('.tm-kpi-card'))?.closest('.tm-kpi-card');
    expect(pendingKpiCard).toBeTruthy();
    fireEvent.click(pendingKpiCard);
    expect(screen.getByText('Task Item 1')).toBeInTheDocument();
    expect(screen.getByText('Task Item 2')).toBeInTheDocument();
    expect(screen.queryByText('Task Item 3')).not.toBeInTheDocument();
  });

  test('CreateTask displays non-blocking holiday/weekly-off schedule availability notice without disabling submit when no approved leave overlaps', async () => {
    global.fetch.mockImplementation((url) => {
      if (url.includes('/branches/list')) {
        return okJson([{ id: 10, name: 'HQ' }]);
      }
      if (url.includes('/departments/list')) {
        return okJson([{ id: 100, name: 'Engineering', branchId: 10 }]);
      }
      if (url.includes('/api/tasks/assignees')) {
        return okJson([
          {
            departmentId: 100,
            departmentName: 'Engineering',
            employees: [{ id: 10, name: 'Priya Dev', branchId: 10, departmentId: 100, roleName: 'EMPLOYEE' }],
          },
        ]);
      }
      if (url.includes('/policies/attendance/active')) {
        return okJson({ status: 200, response: { id: 1, weeklyOffPolicy: 'SUN_ONLY' } });
      }
      if (url.includes('/api/holidays')) {
        return okJson({ status: 200, response: [{ id: 5, name: 'Christmas Day', date: '2026-12-25' }] });
      }
      if (url.includes('/api/leaves/availability')) {
        return okJson({ status: 200, response: [] });
      }
      return okJson([]);
    });

    render(<CreateTask />);
    await screen.findByText('HQ');

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '10' } });
    fireEvent.change(selects[1], { target: { value: '100' } });
    await screen.findByText(/Priya Dev/);
    fireEvent.change(selects[2], { target: { value: '10' } });

    fireEvent.change(screen.getByLabelText(/Start Date/i), { target: { value: '2026-12-24' } });
    fireEvent.change(screen.getByLabelText(/Deadline/i), { target: { value: '2026-12-25' } });

    expect(await screen.findByText(/Christmas Day on 2026-12-25/i)).toBeInTheDocument();

    // Non-blocking: Create Task remains enabled
    const submitBtn = screen.getByRole('button', { name: /Create Task/i });
    expect(submitBtn).not.toBeDisabled();
  });
});
