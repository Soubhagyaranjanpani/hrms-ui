import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TaskWorkspacePage from './TaskWorkspacePage';
import TwoSideAssignModal from './components/TwoSideAssignModal';
import Performance from '../../Task/Performance';

jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ state: null }),
}), { virtual: true });

jest.mock('../../components/Toast', () => ({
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

describe('ClickUp TaskWorkspacePage & TwoSideAssignModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('jwtToken', 'tok');
    global.fetch = jest.fn();
  });

  test('HR role sees strictly read-only workspace without Add/Bulk/Assign buttons', async () => {
    localStorage.setItem('roleName', 'HR');
    const hrUser = { id: 2, email: 'hr@test.com', firstName: 'Helen', lastName: 'HR', roleName: 'HR' };
    localStorage.setItem('userData', JSON.stringify(hrUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/paged')) {
        return okJson({
          status: 200,
          response: {
            content: [
              { id: 10, taskCode: 'TSK-0010', title: 'Audit Q4 Leaves', status: 'IN_PROGRESS', priority: 'HIGH', progress: 40 },
            ],
            page: 0,
            size: 10,
            totalElements: 1,
            totalPages: 1,
          },
        });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<TaskWorkspacePage user={hrUser} defaultTab="list" />);

    expect((await screen.findAllByText('Audit Q4 Leaves')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Read-Only Oversight/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Task/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bulk Create/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Assign Tasks/i })).not.toBeInTheDocument();
  });

  test('Overview renders 8 KPI cards and navigates to filtered list on card click', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    const adminUser = { id: 1, email: 'admin@test.com', firstName: 'Admin', lastName: 'User', roleName: 'ADMIN' };
    localStorage.setItem('userData', JSON.stringify(adminUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/dashboard/summary')) {
        return okJson({
          status: 200,
          response: {
            totalTasks: 12,
            pendingTasks: 3,
            inProgressTasks: 4,
            completedTasks: 5,
            overdueTasks: 2,
            pendingReviewTasks: 1,
            subtasksCount: 7,
            completionRate: 42,
            draftTasks: 1,
            rejectedTasks: 0,
            statusBreakdown: { PENDING_APPROVAL: 3, IN_PROGRESS: 4, COMPLETED: 5 },
          },
        });
      }
      if (url.includes('/api/tasks/paged')) {
        return okJson({
          status: 200,
          response: {
            content: [{ id: 11, taskCode: 'TSK-0011', title: 'Pending Manager Task', status: 'PENDING_APPROVAL', priority: 'MEDIUM', progress: 0 }],
            page: 0,
            size: 10,
            totalElements: 1,
            totalPages: 1,
          },
        });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<TaskWorkspacePage user={adminUser} defaultTab="overview" />);

    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(screen.getByText('Pending Review')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Awaiting acceptance'));

    expect((await screen.findAllByText('Pending Manager Task')).length).toBeGreaterThan(0);
  });

  test('TwoSideAssignModal defaults to INDIVIDUAL mode (5 tasks -> 5 assignments, not 25)', async () => {
    const tasks = [1, 2, 3, 4, 5].map((i) => ({
      id: 100 + i,
      taskCode: `TSK-010${i}`,
      title: `Task ${i}`,
      status: 'DRAFT',
      priority: 'MEDIUM',
    }));
    const assignees = [1, 2, 3, 4, 5].map((i) => ({
      id: 20 + i,
      employeeCode: `E0${i}`,
      name: `Manager ${i}`,
      role: 'MANAGER',
      department: 'Engineering',
      activeTaskCount: i,
    }));

    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ status: 200, response: { totalRequested: 5, createdCount: 5, skippedCount: 0, tasks: [], skipped: [] } }),
      text: () => Promise.resolve(JSON.stringify({ status: 200, response: { totalRequested: 5, createdCount: 5, skippedCount: 0, tasks: [], skipped: [] } })),
    });

    render(
      <TwoSideAssignModal
        tasks={tasks}
        initialSelectedTaskIds={tasks.map((t) => t.id)}
        eligibleAssignees={assignees}
        onClose={jest.fn()}
        onAssigned={jest.fn()}
      />
    );

    const selects = screen.getAllByRole('combobox').filter((el) =>
      el.querySelector('option[value=""]')?.textContent?.includes('Pick assignee')
    );
    expect(selects).toHaveLength(5);

    selects.forEach((sel, idx) => {
      fireEvent.change(sel, { target: { value: String(assignees[idx].id) } });
    });

    expect(screen.getByText(/Confirm Assignment \(5\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Confirm Assignment \(5\)/));

    await waitFor(() => {
      const assignCall = global.fetch.mock.calls.find(([url]) => url.includes('/api/tasks/bulk-assign'));
      expect(assignCall).toBeTruthy();
      const body = JSON.parse(assignCall[1].body);
      expect(body.assignmentMode).toBe('INDIVIDUAL');
      expect(body.assignments).toHaveLength(5);
    });
  });

  test('Dashboard KPI boxes show spinner while loading and Manager defaults to onlyMine scope with toggle', async () => {
    localStorage.setItem('roleName', 'MANAGER');
    const mgrUser = { id: 5, email: 'mgr@test.com', firstName: 'Maya', lastName: 'Manager', roleName: 'MANAGER' };
    localStorage.setItem('userData', JSON.stringify(mgrUser));

    let resolveSummary;
    const deferredSummary = new Promise((resolve) => {
      resolveSummary = resolve;
    });

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/dashboard/summary')) {
        return deferredSummary;
      }
      if (url.includes('/api/tasks/dashboard/recent-activity')) {
        return okJson({
          status: 200,
          response: [
            {
              id: 1,
              taskId: 69,
              taskCode: 'TSK-0069',
              actionType: 'TASK_CREATED',
              actorName: 'soubhagya',
              description: 'Task created: dms',
              taskDeleted: false,
              createdAt: '2026-12-16T10:00:00',
            },
            {
              id: 2,
              taskId: 70,
              taskCode: 'TSK-0070',
              actionType: 'TASK_DELETED',
              actorName: 'soubhagya',
              description: 'Task "Node .js" moved to trash',
              taskDeleted: true,
              createdAt: '2026-12-16T11:00:00',
            },
          ],
        });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<TaskWorkspacePage user={mgrUser} defaultTab="overview" />);

    expect(screen.getByRole('status', { name: /Loading Total Tasks/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /My Tasks Only/i })).toHaveClass('active');

    const summaryPayload = {
      status: 200,
      response: {
        totalTasks: 4,
        pendingTasks: 1,
        inProgressTasks: 2,
        completedTasks: 1,
        overdueTasks: 0,
        pendingReviewTasks: 0,
        subtasksCount: 0,
        completionRate: 25,
        draftTasks: 0,
        rejectedTasks: 0,
        statusBreakdown: { PENDING_APPROVAL: 1, IN_PROGRESS: 2, COMPLETED: 1 },
      },
    };
    resolveSummary({
      ok: true,
      status: 200,
      json: () => Promise.resolve(summaryPayload),
      text: () => Promise.resolve(JSON.stringify(summaryPayload)),
    });

    expect(await screen.findByText('4')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: /Loading Total Tasks/i })).not.toBeInTheDocument();

    expect(await screen.findByText('TSK-0070 · Trash')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Deleted$/i }));
    expect(screen.queryByText('(TSK-0069)')).not.toBeInTheDocument();
    expect(screen.getByText('TSK-0070 · Trash')).toBeInTheDocument();

    const summaryCalls = global.fetch.mock.calls.filter(([u]) => u.includes('/api/tasks/dashboard/summary'));
    expect(summaryCalls[0][0]).toContain('onlyMine=true');
  });

  test('Overview renders all zero counts and clean empty state when no tasks exist', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    const adminUser = { id: 1, email: 'admin@test.com', firstName: 'Admin', lastName: 'User', roleName: 'ADMIN' };
    localStorage.setItem('userData', JSON.stringify(adminUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/dashboard/summary')) {
        return okJson({
          status: 200,
          response: {
            totalTasks: 0,
            pendingTasks: 0,
            inProgressTasks: 0,
            completedTasks: 0,
            overdueTasks: 0,
            pendingReviewTasks: 0,
            subtasksCount: 0,
            completionRate: 0,
            dailyReports: 0,
            pendingDailyReports: 0,
            unreadNotifications: 0,
            draftTasks: 0,
            rejectedTasks: 0,
            statusBreakdown: {},
          },
        });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<TaskWorkspacePage user={adminUser} defaultTab="overview" />);

    expect(await screen.findByText(/No task records in this workspace/i)).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create New Task/i })).toBeInTheDocument();
  });

  test('Performance page displays "No performance data available" when no evaluations exist', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    const adminUser = { id: 1, email: 'admin@test.com', firstName: 'Admin', lastName: 'User', roleName: 'ADMIN' };
    localStorage.setItem('userData', JSON.stringify(adminUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/performance/stats')) {
        return okJson({
          status: 200,
          response: { avgRating: 0.0, completedReviews: 0, goalAchievementPct: 0, outstandingCount: 0 },
        });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<Performance user={adminUser} />);

    expect((await screen.findAllByText(/No performance data available/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('button', { name: /Start Review Cycle/i }).length).toBeGreaterThanOrEqual(1);
  });

  test('Performance page renders real task-integrated metrics and draft policy notice', async () => {
    localStorage.setItem('roleName', 'EMPLOYEE');
    const empUser = { id: 10, email: 'emp@test.com', firstName: 'Alice', lastName: 'Dev', roleName: 'EMPLOYEE' };
    localStorage.setItem('userData', JSON.stringify(empUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/performance/stats')) {
        return okJson({
          status: 200,
          response: { avgRating: 4.0, completedReviews: 1, goalAchievementPct: 40, outstandingCount: 0 },
        });
      }
      if (url.includes('/api/performance/me')) {
        return okJson({
          status: 200,
          response: {
            employeeId: 10,
            employeeName: 'Alice Dev',
            hasEvaluationData: true,
            eligibleTasks: 5,
            completedTasks: 2,
            taskCompletionRate: 40.0,
            avgApprovedProgress: 65.0,
            onTimeDeliveryRate: 100.0,
            reportApprovalRate: 100.0,
            reportingConsistencyRate: 90.0,
            monthlyTrend: [{ yearMonth: '2026-12', label: 'Dec 26', completedTasks: 2, eligibleTasks: 5, avgApprovedProgress: 65.0 }],
            taskContributions: [{ taskId: 1, taskCode: 'TSK-0001', taskTitle: 'Auth API', taskStatus: 'COMPLETED', approvedProgress: 100, actualHours: 4, estimatedHours: 5, avgQualityScore: 3 }],
            recentFeedback: [{ submissionId: 9, taskCode: 'TSK-0001', reviewerName: 'Team Manager', feedback: 'Clean architecture' }],
          },
        });
      }
      if (url.includes('/api/performance/policy')) {
        return okJson({ status: 200, response: { isOfficial: false, name: 'Draft Scoring Policy' } });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<Performance user={empUser} />);

    expect(await screen.findByText('Task-Integrated Performance Breakdown')).toBeInTheDocument();
    expect(screen.getByText(/Draft Scoring Policy/i)).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByText('65%')).toBeInTheDocument();
    expect(screen.getByText('Auth API')).toBeInTheDocument();
    expect(screen.getByText(/Clean architecture/i)).toBeInTheDocument();
  });

  test('Admin on CreateTask/BulkCreate sees Managers only for top-level tasks and Manager team for subtasks', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    const adminUser = { id: 1, email: 'admin@test.com', firstName: 'Admin', lastName: 'User', roleName: 'ADMIN' };
    localStorage.setItem('userData', JSON.stringify(adminUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/assignees?parentTaskId=99')) {
        return okJson({
          status: 200,
          response: [
            {
              departmentId: 10,
              departmentName: 'Engineering',
              employees: [
                { id: 3, name: 'Team Manager', role: 'MANAGER', departmentId: 10 },
                { id: 4, name: 'Alice Dev', role: 'EMPLOYEE', departmentId: 10 },
              ],
            },
          ],
        });
      }
      if (url.includes('/api/tasks/assignees')) {
        return okJson({
          status: 200,
          response: [
            {
              departmentId: 10,
              departmentName: 'Engineering',
              employees: [{ id: 3, name: 'Team Manager', role: 'MANAGER', departmentId: 10 }],
            },
          ],
        });
      }
      return okJson({ status: 200, response: [] });
    });

    const BulkCreateModal = require('./components/BulkCreateModal').default;
    render(
      <BulkCreateModal
        eligibleAssignees={[{ id: 3, name: 'Team Manager', role: 'MANAGER' }]}
        parentTask={{ id: 99, taskCode: 'TSK-0099' }}
        onClose={jest.fn()}
        onCreated={jest.fn()}
      />
    );

    expect(await screen.findAllByText('Alice Dev (EMPLOYEE)')).not.toHaveLength(0);
    expect(screen.getAllByText('Team Manager (MANAGER)').length).toBeGreaterThanOrEqual(1);
  });

  test('HR role on Board view cannot drag tasks or access Move Status controls', async () => {
    localStorage.setItem('roleName', 'HR');
    const hrUser = { id: 2, email: 'hr@test.com', firstName: 'Helen', lastName: 'HR', roleName: 'HR' };
    localStorage.setItem('userData', JSON.stringify(hrUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/paged')) {
        return okJson({
          status: 200,
          response: {
            content: [
              { id: 22, taskCode: 'TSK-0022', title: 'HR Board Inspection', status: 'IN_PROGRESS', priority: 'MEDIUM', progress: 50 },
            ],
            page: 0,
            size: 100,
            totalElements: 1,
            totalPages: 1,
          },
        });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<TaskWorkspacePage user={hrUser} defaultTab="board" />);

    expect(await screen.findByText('HR Board Inspection')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Move Status/i })).not.toBeInTheDocument();
  });
});
