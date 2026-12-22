import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TaskProgressDashboard from './pages/TaskProgressDashboard';
import PerformanceDashboard from './pages/PerformanceDashboard';
import LeaveConflictModal from './components/LeaveConflictModal';
import FinalSubmissionModal from './components/FinalSubmissionModal';
import DailyReportForm from './components/DailyReportForm';
import TaskCalendarView from './components/TaskCalendarView';
import Sidebar from '../../components/Sidebar';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/TaskProgress', search: '', state: null }),
  NavLink: ({ children, to }) => <a href={to}>{children}</a>,
}), { virtual: true });

jest.mock('react-chartjs-2', () => ({
  Bar: () => <div data-testid="mock-bar-chart" />,
  Line: () => <div data-testid="mock-line-chart" />,
}));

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

describe('Redesigned Task Progress & Performance Dashboards', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('jwtToken', 'test-token');
    global.fetch = jest.fn();
  });

  test('TaskProgressDashboard renders 8 summary cards, server-side paged table, and HR read-only badge', async () => {
    localStorage.setItem('roleName', 'HR');
    const hrUser = { id: 2, email: 'hr@co.com', firstName: 'Helen', lastName: 'HR', roleName: 'HR' };
    localStorage.setItem('userData', JSON.stringify(hrUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/progress/summary')) {
        return okJson({
          status: 200,
          response: {
            totalAssignedTasks: 12,
            notStartedTasks: 3,
            inProgressTasks: 4,
            completedTasks: 5,
            overdueTasks: 2,
            pendingReviewTasks: 1,
            pendingDailyReports: 2,
            approvedReports: 9,
            rejectedReports: 1,
            overallCompletionPercentage: 68.5,
            taskCompletionRate: 41.7,
            subtasksCount: 4,
            statusBreakdown: { PENDING_APPROVAL: 3, IN_PROGRESS: 4, COMPLETED: 5 },
            dailyTrend: [{ date: '2026-12-17', submissions: 3, approved: 2 }],
          },
        });
      }
      if (url.includes('/api/progress/tasks')) {
        return okJson({
          status: 200,
          response: {
            content: [
              {
                id: 101,
                taskCode: 'TSK-0101',
                title: 'Quarterly Payroll Audit',
                status: 'IN_PROGRESS',
                priority: 'HIGH',
                assignedToName: 'Alice Dev',
                managerName: 'Team Manager',
                departmentName: 'Engineering',
                branchName: 'HQ',
                subtaskCount: 2,
                completedSubtaskCount: 1,
                approvedProgress: 60,
                reportedProgress: 80,
                approvedReportsCount: 3,
                pendingReportsCount: 1,
                rejectedReportsCount: 0,
                overdue: false,
                dueDate: '2026-12-25T18:00:00',
                updatedAt: '2026-12-18T10:00:00',
              },
            ],
            page: 0,
            size: 10,
            totalElements: 1,
            totalPages: 1,
            first: true,
            last: true,
          },
        });
      }
      if (url.includes('/api/tasks/dashboard/summary')) {
        return okJson({ status: 200, response: { totalTasks: 12, pendingTasks: 3, overdueTasks: 2 } });
      }
      return okJson({ status: 200, response: [] });
    });

    render(<TaskProgressDashboard user={hrUser} />);

    expect(await screen.findByText('Quarterly Payroll Audit')).toBeInTheDocument();
    expect(screen.getByText(/Read-Only Oversight/i)).toBeInTheDocument();
    expect(screen.getByText('68.5%')).toBeInTheDocument();
    expect(screen.getByText('Reported 80% (pending approval)')).toBeInTheDocument();
  });

  test('PerformanceDashboard renders Manager Performance tab with turnaround hours & insufficient data indicator', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    const adminUser = { id: 1, email: 'admin@co.com', firstName: 'Admin', lastName: 'User', roleName: 'ADMIN' };
    localStorage.setItem('userData', JSON.stringify(adminUser));

    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/performance/dashboard')) {
        return okJson({
          status: 200,
          response: {
            totalEmployeesInScope: 2,
            evaluatedEmployeesCount: 1,
            insufficientDataEmployeesCount: 1,
            totalEligibleTasks: 5,
            totalCompletedTasks: 3,
            totalOverdueTasks: 0,
            pendingReviewWorkload: 1,
            overallCompletionRate: 60.0,
            overallOnTimeDeliveryRate: 100.0,
            overallApprovedProgress: 75.0,
            overallCompositeScore: 84.5,
            scoringPolicy: { isOfficial: false, weightTaskCompletion: 35, weightOnTimeDelivery: 25, weightManagerQuality: 20, weightReportingConsistency: 10, weightApprovedProgress: 10 },
            monthlyTrend: [{ yearMonth: '2026-12', label: 'Dec 26', eligibleTasks: 5, completedTasks: 3, completionRate: 60, avgApprovedProgress: 75, onTimeDeliveryRate: 100 }],
            topPerformers: [{ employeeId: 5, name: 'Alice Dev', department: 'Engineering', rating: 4.4, improvementPercent: '60%' }],
            departmentBreakdown: [],
          },
        });
      }
      if (url.includes('/api/performance/employees/paged')) {
        return okJson({
          status: 200,
          response: {
            content: [
              {
                employeeId: 5,
                employeeName: 'Alice Dev',
                departmentName: 'Engineering',
                branchName: 'HQ',
                roleName: 'EMPLOYEE',
                eligibleTasks: 5,
                completedTasks: 3,
                taskCompletionRate: 60,
                onTimeDeliveryRate: 100,
                avgApprovedProgress: 75,
                dailyReportsApproved: 4,
                pendingReportReviews: 0,
                revisionRequestsCount: 0,
                overdueTasks: 0,
                compositeScore: 84.5,
                derivedRatingOutOf5: 4.4,
                hasEvaluationData: true,
              },
              {
                employeeId: 7,
                employeeName: 'Charlie Idle',
                departmentName: 'Engineering',
                branchName: 'HQ',
                roleName: 'EMPLOYEE',
                eligibleTasks: 0,
                completedTasks: 0,
                overdueTasks: 0,
                dailyReportsApproved: 0,
                pendingReportReviews: 0,
                revisionRequestsCount: 0,
                hasEvaluationData: false,
              },
            ],
            page: 0,
            size: 10,
            totalElements: 2,
            totalPages: 1,
          },
        });
      }
      if (url.includes('/api/performance/managers/paged')) {
        return okJson({
          status: 200,
          response: {
            content: [
              {
                managerId: 3,
                managerName: 'Manager One',
                departmentName: 'Engineering',
                branchName: 'HQ',
                teamSize: 2,
                ownEligibleTasks: 2,
                ownCompletedTasks: 2,
                ownCompletionRate: 100,
                teamEligibleTasks: 5,
                teamCompletedTasks: 3,
                teamOverdueTasks: 0,
                teamCompletionRate: 60,
                teamDeadlineComplianceRate: 100,
                teamAvgApprovedProgress: 75,
                pendingReviewWorkload: 1,
                reviewedSubmissionsCount: 4,
                avgReviewTurnaroundHours: 5.5,
                compositeScore: 88.2,
                derivedRatingOutOf5: 4.5,
                hasEvaluationData: true,
              },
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

    render(<PerformanceDashboard user={adminUser} />);

    expect(await screen.findByText('Charlie Idle')).toBeInTheDocument();
    expect(screen.getAllByText('Insufficient Data').length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('tab', { name: /Manager Performance/i }));
    expect(await screen.findByText('Manager One')).toBeInTheDocument();
    expect(screen.getByText('5.5h')).toBeInTheDocument();
    expect(screen.getByText('88.2%')).toBeInTheDocument();
  });

  test('LeaveConflictModal displays overlap summary and requires reason to keep original deadline', () => {
    const onApply = jest.fn();
    const onKeep = jest.fn();
    const onOther = jest.fn();
    const onCancel = jest.fn();

    render(
      <LeaveConflictModal
        overlapData={{
          employeeName: 'Alice Dev',
          totalScheduledWorkingDays: 4,
          plannedWorkingHours: 32,
          approvedLeaveDays: 2,
          leaveOverlapHours: 16,
          availableWorkingDays: 2,
          availableWorkingHours: 16,
          originalEndDate: '2026-12-24',
          suggestedDeadline: '2026-12-28',
          summaryMessage: 'Alice Dev has 2 approved leave days overlapping.',
        }}
        onApplySuggestedExtension={onApply}
        onKeepOriginalDeadline={onKeep}
        onSelectAnotherEmployee={onOther}
        onCancel={onCancel}
      />
    );

    expect(screen.getByText('Employee Leave Detected')).toBeInTheDocument();
    expect(screen.getByText(/Alice Dev has 2 approved leave days overlapping/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Keep Original Deadline/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Keep Original/i }));
    expect(onKeep).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText(/Explain why the original deadline/i), {
      target: { value: 'Critical sprint commitment' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Keep Original/i }));
    expect(onKeep).toHaveBeenCalledWith('Critical sprint commitment');

    fireEvent.click(screen.getByRole('button', { name: /Apply Suggested Extension/i }));
    expect(onApply).toHaveBeenCalled();
  });

  test('FinalSubmissionModal blocks submit without proof and submits with valid URL', async () => {
    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/91/submit')) {
        return okJson({ status: 200, response: { id: 700, finalSubmission: true, status: 'SUBMITTED' } });
      }
      return okJson({ status: 200, response: {} });
    });

    const onSubmitted = jest.fn();
    render(
      <FinalSubmissionModal
        task={{ id: 91, taskCode: 'TSK-0091', title: 'Payroll Integration' }}
        onClose={jest.fn()}
        onSubmitted={onSubmitted}
      />
    );

    fireEvent.change(screen.getByPlaceholderText(/Summarize completed deliverables/i), {
      target: { value: 'All unit tests passed' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit Final Work/i }));
    expect(screen.getByText(/requires at least one uploaded proof file or a valid/i)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/https:\/\/github\.com/i), {
      target: { value: 'https://github.com/org/hrms/pull/42' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit Final Work/i }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
  });

  test('DailyReportForm hides submit button and shows lock message when task is completed', async () => {
    localStorage.setItem('roleName', 'EMPLOYEE');
    localStorage.setItem('userData', JSON.stringify({ id: 3, firstName: 'Alice', lastName: 'Dev', roleName: 'EMPLOYEE' }));
    global.fetch.mockResolvedValue(okJson({ status: 200, response: [] }));

    render(
      <DailyReportForm
        fixedTask={{ id: 55, taskCode: 'TSK-0055', title: 'Finished Task', status: 'COMPLETED', progress: 100 }}
        onSubmitted={jest.fn()}
      />
    );

    expect(await screen.findByText(/This task has been completed\. Further daily reports are disabled\./i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Submit Report/i })).not.toBeInTheDocument();
  });

  test('TaskCalendarView displays color legend and renders tasks and approved leaves', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    localStorage.setItem('userData', JSON.stringify({ id: 1, firstName: 'Admin', roleName: 'ADMIN' }));
    global.fetch.mockImplementation((url) => {
      if (url.includes('/api/tasks/calendar')) {
        return okJson({
          status: 200,
          response: {
            tasks: [{ id: 12, title: 'Leave Extended Delivery', dueDate: '2026-12-22T18:00:00', status: 'IN_PROGRESS', deadlineExtended: true }],
            approvedLeaves: [{ employeeId: 3, employeeName: 'Alice Dev', startDate: '2026-12-21', endDate: '2026-12-21', leaveType: 'Annual Leave' }],
            holidays: [{ id: 1, name: 'Christmas', date: '2026-12-25' }],
            weeklyOffDates: ['2026-12-19', '2026-12-20'],
          },
        });
      }
      return okJson({ status: 200, response: {} });
    });

    render(<TaskCalendarView departments={[]} employees={[]} onOpenDrawer={jest.fn()} />);

    expect(await screen.findByText(/Leave Extended Delivery/i)).toBeInTheDocument();
    expect(screen.getByText('Deadline Extended')).toBeInTheDocument();
    expect(screen.getByText('Approved Leave')).toBeInTheDocument();
    expect(screen.getByText('Christmas')).toBeInTheDocument();
  });

  test('Sidebar renders clean consolidated non-duplicate Task Management menu items per role', () => {
    localStorage.setItem('roleName', 'EMPLOYEE');
    localStorage.setItem('userData', JSON.stringify({ id: 3, email: 'alice@co.com', roleName: 'EMPLOYEE' }));

    render(<Sidebar user={{ id: 3, email: 'alice@co.com', roleName: 'Employee' }} />);

    fireEvent.click(screen.getByText('TASK'));
    expect(screen.getByText('My Tasks')).toBeInTheDocument();
    expect(screen.getByText('Daily Reports')).toBeInTheDocument();
    expect(screen.getByText('My Progress')).toBeInTheDocument();
    expect(screen.getByText('Calendar')).toBeInTheDocument();
    expect(screen.queryByText('Work & Performance')).not.toBeInTheDocument();
  });
});
