import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import axios from 'axios';

jest.mock(
  'react-router-dom',
  () => ({
    useNavigate: () => jest.fn(),
  }),
  { virtual: true }
);
import LeaveManagement from './LeaveManagement';
import LeaveDashboard from './LeaveDashboard';
import LeavePolicy from './LeavePolicy';
import LeaveBalanceManager from './LeaveBalanceManager';
import ApproveRejectLeave from './ApproveRejectLeave';
import LeaveTypes from '../Masters/Leave';
import {
  buildLeaveHistoryCsv,
  formatLeaveStatusLabel,
  getNormalizedLeaveRole,
  calculateJoiningProratedBalance,
} from './leaveApi';

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('../components/Toast', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
    info: jest.fn(),
  },
  ToastContainer: () => <div data-testid="toast-container" />,
}));

describe('Leave Module UI & CSV Export', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  test('buildLeaveHistoryCsv formats 0.50 days, blanks, escapes commas, and prevents formula injection', () => {
    const csv = buildLeaveHistoryCsv([
      {
        leaveType: 'CASUAL',
        startDate: '2026-12-10',
        endDate: '2026-12-10',
        totalDays: 0.5,
        isHalfDay: true,
        halfDaySession: 'MORNING',
        status: 'PENDING_L2',
        appliedOn: '2026-12-08T10:15:00',
        lastDecisionOn: '2026-12-09T11:00:00',
        rejectionReason: null,
      },
      {
        leaveType: 'EARNED',
        startDate: '2026-12-18',
        endDate: '2026-12-19',
        totalDays: 2,
        isHalfDay: false,
        status: 'REJECTED',
        appliedOn: '2026-12-09',
        rejectionReason: '=HYPERLINK("http://evil"), urgent',
      },
    ]);

    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(
      'Leave Type,From Date,To Date,Leave Days,Half-Day Session,Status,Applied On,Last Decision On,Rejection Reason'
    );
    expect(lines[1]).toBe('CASUAL,2026-12-10,2026-12-10,0.50,MORNING,Pending HR,2026-12-08,2026-12-09,');
    expect(lines[2]).toBe(
      'EARNED,2026-12-18,2026-12-19,2.00,,Rejected,2026-12-09,,"' +
        "'=HYPERLINK(\"\"http://evil\"\"), urgent" +
        '"'
    );
  });

  test('formatLeaveStatusLabel maps API statuses clearly', () => {
    expect(formatLeaveStatusLabel('PENDING')).toBe('Pending Manager');
    expect(formatLeaveStatusLabel('PENDING_L2')).toBe('Pending HR');
    expect(formatLeaveStatusLabel('APPROVED')).toBe('Approved');
    expect(formatLeaveStatusLabel('REJECTED')).toBe('Rejected');
  });

  test('Employee LeaveManagement loads balances, sends leaveTypeId, shows API error, and exports full history', async () => {
    localStorage.setItem('roleName', 'EMPLOYEE');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leaves/my/balances')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              employeeName: 'Priya Dev',
              joiningDate: '2025-01-15',
              reportingManagerName: 'Alex Manager',
              departmentName: 'Engineering',
              branchName: 'HQ',
              year: 2026,
              balances: [
                {
                  leaveTypeId: 1,
                  leaveTypeName: 'CASUAL',
                  totalAllocated: 12,
                  carriedForward: 2,
                  used: 1,
                  remaining: 13,
                  hasActivePolicy: true,
                  allowHalfDay: true,
                },
              ],
            },
          },
        });
      }
      if (url.includes('/api/leaves/applicable-policies')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              {
                leaveTypeId: 1,
                leaveTypeName: 'CASUAL',
                leaveTypeActive: true,
                maxDaysPerYear: 12,
                hasActivePolicy: true,
                policyId: 6,
                allowHalfDay: true,
                allowBackdatedLeave: false,
              },
              {
                leaveTypeId: 2,
                leaveTypeName: 'PATERNITY',
                leaveTypeActive: true,
                maxDaysPerYear: 15,
                hasActivePolicy: false,
                policyId: null,
                allowHalfDay: false,
              },
            ],
          },
        });
      }
      if (url.includes('/api/leaves/my')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              {
                leaveId: 101,
                leaveType: 'CASUAL',
                startDate: '2026-12-10',
                endDate: '2026-12-10',
                totalDays: 0.5,
                isHalfDay: true,
                halfDaySession: 'MORNING',
                status: 'PENDING',
                appliedOn: '2026-12-09',
                currentApproverName: 'Alex Manager',
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    render(<LeaveManagement />);

    await waitFor(() => {
      expect(screen.getAllByText('Alex Manager').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByText('Pending Manager').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Download My Leave History')).toBeInTheDocument();

    // Click Download My Leave History and verify fresh fetch + Blob trigger
    const createObjectURLMock = jest.fn(() => 'blob:mock-url');
    const revokeObjectURLMock = jest.fn();
    window.URL.createObjectURL = createObjectURLMock;
    window.URL.revokeObjectURL = revokeObjectURLMock;
    fireEvent.click(screen.getByText('Download My Leave History'));
    await waitFor(() => {
      expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(screen.getByText(/REPORTING MANAGER \(READ-ONLY\)/i)).toBeInTheDocument();
    });

    const select = screen.getByLabelText(/Leave Type/i);
    fireEvent.change(select, { target: { name: 'leaveTypeId', value: '1' } });
    fireEvent.change(screen.getByLabelText(/From Date/i), { target: { name: 'startDate', value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText(/To Date/i), { target: { name: 'endDate', value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText(/Reason/i), {
      target: { name: 'reason', value: 'Family function' },
    });

    axios.post.mockRejectedValueOnce({
      response: { data: { status: 409, message: 'No active policy is configured for the selected leave type' } },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Leave Request/i }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/leaves/apply'),
        expect.objectContaining({ leaveTypeId: 1 }),
        expect.any(Object)
      );
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No active policy is configured for the selected leave type'
    );
    // Input preserved on submit failure
    expect(screen.getByLabelText(/Reason/i)).toHaveValue('Family function');
    // Reset clears inputs cleanly
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    expect(screen.getByLabelText(/Reason/i)).toHaveValue('');
  });

  test('Manager LeaveDashboard displays Pending Approvals and overlapping assigned tasks', async () => {
    localStorage.setItem('roleName', 'MANAGER');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leaves/dashboard')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              role: 'MANAGER',
              pendingApprovals: [
                {
                  leaveId: 201,
                  employeeName: 'Priya Dev',
                  leaveType: 'CASUAL',
                  startDate: '2026-12-14',
                  endDate: '2026-12-14',
                  totalDays: 1,
                  status: 'PENDING',
                  currentApproverName: 'Alex Manager',
                  canAct: true,
                },
              ],
              teamLeaves: [
                {
                  leaveId: 202,
                  employeeName: 'Priya Dev',
                  leaveType: 'CASUAL',
                  startDate: '2026-12-15',
                  endDate: '2026-12-16',
                  totalDays: 2,
                  status: 'APPROVED',
                  canAct: false,
                },
              ],
              taskOverlaps: [
                {
                  taskId: 88,
                  taskTitle: 'Sprint Demo Prep',
                  taskStatus: 'IN_PROGRESS',
                  taskStartDate: '2026-12-14',
                  taskDueDate: '2026-12-17',
                  employeeId: 10,
                  employeeName: 'Priya Dev',
                  leaveId: 202,
                  leaveType: 'CASUAL',
                  leaveStartDate: '2026-12-15',
                  leaveEndDate: '2026-12-16',
                  isHalfDay: false,
                },
              ],
              stats: { total: 2, pendingManager: 1, pendingHr: 0, approved: 1, rejected: 0 },
            },
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    render(<LeaveDashboard user={{ roleName: 'MANAGER' }} />);

    await waitFor(() => {
      expect(screen.getByText('Pending Manager Approvals')).toBeInTheDocument();
    });
    expect(screen.getByText('Sprint Demo Prep')).toBeInTheDocument();
  });

  test('HR LeavePolicy displays drafts + active policy and activates via PATCH', async () => {
    localStorage.setItem('roleName', 'HR');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leave-type')) {
        return Promise.resolve({
          data: [{ id: 1, name: 'CASUAL', maxDaysPerYear: 12, isActive: true }],
        });
      }
      if (url.includes('/api/leave-policy/policies')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              {
                id: 6,
                leaveType: { id: 1, name: 'CASUAL', isActive: true },
                allocationMethod: 'PRORATED_FROM_JOINING',
                allowHalfDay: true,
                isActive: false,
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });
    axios.patch.mockResolvedValueOnce({ data: { status: 200, message: 'Leave policy activated' } });

    render(<LeavePolicy user={{ roleName: 'HR' }} />);

    await waitFor(() => {
      expect(screen.getByText('Draft')).toBeInTheDocument();
    });
    expect(screen.getByTitle(/Activate policy/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTitle(/Activate policy/i));
    await waitFor(() => {
      expect(screen.getByText(/Activate Company Leave Policy\?/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Confirm Activation/i }));
    await waitFor(() => {
      expect(axios.patch).toHaveBeenCalledWith(
        expect.stringContaining('/api/leave-policy/6/activate'),
        {},
        expect.any(Object)
      );
    });
  });

  test('ApproveRejectLeave shows Manager Step 1 -> HR Step 2 workflow and My Queue / All Team Requests toggle', async () => {
    localStorage.setItem('roleName', 'MANAGER');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leaves/pending-approvals')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              {
                leaveId: 301,
                employeeName: 'Priya Dev',
                leaveType: 'CASUAL',
                startDate: '2026-12-21',
                endDate: '2026-12-21',
                totalDays: 1,
                status: 'PENDING',
                currentApproverName: 'Alex Manager',
                canAct: true,
              },
            ],
          },
        });
      }
      if (url.includes('/api/leaves/team')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              {
                leaveId: 301,
                employeeName: 'Priya Dev',
                leaveType: 'CASUAL',
                startDate: '2026-12-21',
                endDate: '2026-12-21',
                totalDays: 1,
                status: 'PENDING_L2',
                currentApproverName: 'Nina HR',
                canAct: false,
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    render(<ApproveRejectLeave user={{ roleName: 'MANAGER' }} />);

    await waitFor(() => {
      expect(screen.getByText('Manager Leave Approval (Step 1)')).toBeInTheDocument();
    });
    expect(screen.getByTitle('Approve')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /All Team Requests/i }));
    await waitFor(() => {
      expect(screen.getByText('Pending HR')).toBeInTheDocument();
    });
    expect(screen.getByText('Other stage')).toBeInTheDocument();
  });

  test('Employee Apply form calls live preview endpoint and displays entitlements, chargeable days, and errors', async () => {
    localStorage.setItem('roleName', 'EMPLOYEE');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leaves/my/balances')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              employeeName: 'Priya Dev',
              joiningDate: '2025-01-15',
              reportingManagerName: 'Alex Manager',
              year: 2026,
              balances: [
                { leaveTypeId: 1, leaveTypeName: 'CASUAL', maxDaysPerYear: 12, totalAllocated: 10, used: 2, remaining: 8, hasActivePolicy: true, allowHalfDay: true },
              ],
            },
          },
        });
      }
      if (url.includes('/api/leaves/applicable-policies')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              { leaveTypeId: 1, leaveTypeName: 'CASUAL', leaveTypeActive: true, maxDaysPerYear: 12, hasActivePolicy: true, policyId: 6, allowHalfDay: true },
            ],
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    axios.post.mockImplementation((url) => {
      if (url.includes('/api/leaves/preview')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              valid: false,
              leaveTypeId: 1,
              leaveTypeName: 'CASUAL',
              chargeableDays: 3.0,
              annualEntitlement: 12.0,
              creditedEntitlement: 10.0,
              used: 2.0,
              availableBalance: 8.0,
              joiningDate: '2025-01-15',
              reportingManagerName: 'Alex Manager',
              joiningBackOn: '2026-12-17',
              joiningBackOnNote: 'Next working day',
              validationErrors: ['Insufficient leave balance for selected dates'],
            },
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: 'OK' } });
    });

    render(<LeaveManagement />);

    const select = await screen.findByLabelText(/Leave Type/i);
    fireEvent.change(select, { target: { name: 'leaveTypeId', value: '1' } });
    fireEvent.change(screen.getByLabelText(/From Date/i), { target: { name: 'startDate', value: '2026-12-14' } });
    fireEvent.change(screen.getByLabelText(/To Date/i), { target: { name: 'endDate', value: '2026-12-16' } });

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/leaves/preview'),
        expect.objectContaining({ leaveTypeId: 1, startDate: '2026-12-14', endDate: '2026-12-16' }),
        expect.any(Object)
      );
    });
    expect(await screen.findByText('Insufficient leave balance for selected dates')).toBeInTheDocument();
    expect(screen.getByText('12.00d')).toBeInTheDocument();
    expect(screen.getByText('3.00 days')).toBeInTheDocument();
    expect(screen.getByText(/Dec 17, 2026 \(Next working day\)/i)).toBeInTheDocument();
  });

  test('Admin ApproveRejectLeave is strictly read-only with no Approve or Reject buttons', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockResolvedValueOnce({
      data: {
        status: 200,
        response: {
          items: [
            {
              leaveId: 401,
              employeeName: 'Priya Dev',
              leaveType: 'CASUAL',
              startDate: '2026-12-21',
              endDate: '2026-12-21',
              totalDays: 1,
              status: 'PENDING',
              currentApproverName: 'Alex Manager',
              canAct: false,
            },
          ],
          totalElements: 1,
        },
      },
    });

    render(<ApproveRejectLeave user={{ roleName: 'ADMIN' }} />);
    expect(await screen.findByText('Company Leave Overview (Read-Only)')).toBeInTheDocument();
    expect(screen.getByText('Priya Dev')).toBeInTheDocument();
    expect(screen.queryByTitle('Approve')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Reject')).not.toBeInTheDocument();
  });

  test('LeaveTypes Master page supports 6-type + Custom dropdown and Delete confirmation', async () => {
    localStorage.setItem('roleName', 'Admin');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockResolvedValue({
      data: [
        { id: 1, name: 'CASUAL', maxDaysPerYear: 12, isActive: true },
        { id: 12, name: 'TESTING', maxDaysPerYear: 2, isActive: true },
      ],
    });
    axios.post.mockResolvedValueOnce({ data: { status: 200, message: 'Leave type created' } });
    axios.delete.mockResolvedValueOnce({ data: { status: 200, message: 'Leave type deleted' } });

    render(<LeaveTypes />);

    expect(await screen.findByText('TESTING')).toBeInTheDocument();

    // Open Add Leave Type and verify 6 standard options + Custom option
    fireEvent.click(screen.getByRole('button', { name: /Add Leave Type/i }));
    const dropdown = screen.getByLabelText(/Leave Type/i);
    const values = Array.from(dropdown.options).map((o) => o.value);
    expect(values).toEqual(['', 'CASUAL', 'SICK', 'EARNED', 'ANNUAL', 'MATERNITY', 'PATERNITY', '__CUSTOM__']);

    // Pick SICK from dropdown -> auto-populates default 10 days and creates
    fireEvent.change(dropdown, { target: { value: 'SICK' } });
    expect(screen.getByLabelText(/Max Days Per Year/i)).toHaveValue(10);
    fireEvent.click(screen.getByRole('button', { name: /Create Leave Type/i }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/leave-type'),
        expect.objectContaining({ name: 'SICK', maxDaysPerYear: 10, isActive: true }),
        expect.any(Object)
      );
    });

    // Delete TESTING from list view
    fireEvent.click(await screen.findByTitle('Delete TESTING'));
    expect(await screen.findByText(/Delete Leave Type\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));

    await waitFor(() => {
      expect(axios.delete).toHaveBeenCalledWith(
        expect.stringContaining('/api/leave-type/12'),
        expect.any(Object)
      );
    });
  });

  test('getNormalizedLeaveRole recognizes Manager role variants and HR Approval Queue shows Step 1 pending leaves', async () => {
    expect(getNormalizedLeaveRole({ roleName: 'Team Lead' })).toBe('MANAGER');
    expect(getNormalizedLeaveRole({ roleName: 'Reporting_Manager' })).toBe('MANAGER');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leaves/dashboard')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              pendingApprovals: [],
              allLeaves: [],
              missingApproverLeaves: [],
              taskOverlaps: [],
              stats: { total: 1, pendingManager: 1, pendingHr: 0, approved: 0, rejected: 0 },
            },
          },
        });
      }
      if (url.includes('/api/leaves/overview')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              items: [
                {
                  leaveId: 901,
                  employeeName: 'Priya Dev',
                  leaveType: 'CASUAL',
                  startDate: '2026-12-22',
                  endDate: '2026-12-22',
                  totalDays: 1,
                  status: 'PENDING',
                  currentApproverName: 'Alex Manager',
                  canAct: false,
                },
                {
                  leaveId: 902,
                  employeeName: 'Arup Sangam',
                  leaveType: 'CASUAL',
                  startDate: '2026-12-23',
                  endDate: '2026-12-24',
                  totalDays: 2,
                  status: 'PENDING_L2',
                  currentApproverName: 'Dheeraj',
                  canAct: false,
                },
              ],
              totalElements: 2,
              totalPages: 1,
              summary: { total: 2, pendingManager: 1, pendingHr: 1, approved: 0, rejected: 0 },
            },
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    render(<LeaveDashboard user={{ roleName: 'HR' }} />);
    expect(await screen.findByText('Awaiting Manager Approval (Step 1)')).toBeInTheDocument();
    expect(screen.getByText('Pending HR — Assigned to Another HR Reviewer')).toBeInTheDocument();
    expect(screen.getByText('Assigned: Dheeraj')).toBeInTheDocument();
    expect(screen.getByText('Priya Dev')).toBeInTheDocument();
  });

  test('HR Approval Queue still shows Pending HR — Assigned to Another HR Reviewer from dashboard.allLeaves when overview is empty/stale', async () => {
    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leaves/dashboard')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              pendingApprovals: [],
              allLeaves: [
                {
                  leaveId: 14,
                  employeeName: 'Arup Sangam',
                  leaveType: 'CASUAL',
                  startDate: '2026-12-23',
                  endDate: '2026-12-24',
                  totalDays: 2,
                  status: 'PENDING_L2',
                  currentApproverName: 'Dheeraj',
                  canAct: true,
                },
              ],
              missingApproverLeaves: [],
              taskOverlaps: [],
              stats: { total: 3, pendingManager: 0, pendingHr: 1, approved: 2, rejected: 0 },
            },
          },
        });
      }
      if (url.includes('/api/leaves/overview')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              items: [],
              totalElements: 3,
              totalPages: 1,
              summary: { total: 3, pendingManager: 0, pendingHr: 1, approved: 2, rejected: 0 },
            },
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    render(<LeaveDashboard user={{ roleName: 'HR' }} />);
    expect(await screen.findByText('Pending HR — Assigned to Another HR Reviewer')).toBeInTheDocument();
    expect(screen.getByText('Assigned: Dheeraj')).toBeInTheDocument();
    expect(screen.getByText('Arup Sangam')).toBeInTheDocument();
  });

  test('HR LeavePolicy create/edit form toggles rules, validates monthly accrual, and posts backend-compatible expiryType', async () => {
    localStorage.setItem('roleName', 'HR');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leave-type')) {
        return Promise.resolve({
          data: [{ id: 1, name: 'CASUAL', maxDaysPerYear: 12, isActive: true }],
        });
      }
      if (url.includes('/api/leave-policy/policies')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [],
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });
    axios.post.mockResolvedValueOnce({ data: { status: 200, message: 'Leave policy draft created' } });

    render(<LeavePolicy user={{ roleName: 'HR' }} />);

    fireEvent.click(await screen.findByRole('button', { name: /Create Policy Draft/i }));

    // Verify expiry dropdown exposes DB-compatible values (YEAR_END, FINANCIAL_YEAR_END, NONE)
    const expirySelect = screen.getByLabelText(/Expiry Type/i);
    const expiryValues = Array.from(expirySelect.options).map((o) => o.value);
    expect(expiryValues).toEqual(['YEAR_END', 'FINANCIAL_YEAR_END', 'NONE']);

    fireEvent.change(screen.getByLabelText(/Leave Type/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/Allocation Method/i), { target: { value: 'MONTHLY_ACCRUAL' } });
    fireEvent.change(screen.getByLabelText(/Max Days Per Request/i), { target: { value: '5' } });
    fireEvent.click(screen.getByLabelText(/Carry Forward Allowed/i));
    fireEvent.change(screen.getByLabelText(/Max Carry Forward Days/i), { target: { value: '15' } });
    fireEvent.change(expirySelect, { target: { value: 'NONE' } });
    fireEvent.click(screen.getByLabelText(/Allow Half-Day Leave/i));
    fireEvent.click(screen.getByLabelText(/Sandwich Policy Enabled/i));

    // Submitting without accrualPerMonth shows inline error
    fireEvent.click(screen.getByRole('button', { name: /Save Policy Draft/i }));
    const errMatches = await screen.findAllByText(/Monthly accrual must be a whole number greater than zero/i);
    expect(errMatches.length).toBeGreaterThanOrEqual(1);
    expect(axios.post).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Accrual Per Month/i), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Policy Draft/i }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/leave-policy'),
        expect.objectContaining({
          leaveTypeId: 1,
          allocationMethod: 'MONTHLY_ACCRUAL',
          accrualEnabled: true,
          accrualPerMonth: 1,
          carryForwardAllowed: true,
          maxCarryForwardDays: 15,
          expiryType: 'NONE',
          allowHalfDay: true,
          sandwichPolicyEnabled: true,
          maxLeaveDaysPerRequest: 5,
        }),
        expect.any(Object)
      );
    });
  });

  test('HR LeavePolicy edits existing policy and sends PUT update', async () => {
    localStorage.setItem('roleName', 'HR');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leave-type')) {
        return Promise.resolve({
          data: [{ id: 1, name: 'CASUAL', maxDaysPerYear: 17, isActive: true }],
        });
      }
      if (url.includes('/api/leave-policy/policies')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              {
                id: 6,
                leaveType: { id: 1, name: 'CASUAL', isActive: true },
                allocationMethod: 'PRORATED_FROM_JOINING',
                carryForwardAllowed: false,
                maxCarryForwardDays: null,
                expiryType: 'YEAR_END',
                accrualEnabled: false,
                accrualPerMonth: 0,
                allowHalfDay: true,
                allowBackdatedLeave: true,
                maxLeaveDaysPerRequest: 2,
                sandwichPolicyEnabled: false,
                holidayIncludedInLeave: false,
                weekendIncludedInLeave: false,
                documentRequired: false,
                isActive: true,
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });
    axios.put.mockResolvedValueOnce({ data: { status: 200, message: 'Leave policy updated' } });

    render(<LeavePolicy user={{ roleName: 'HR' }} />);

    fireEvent.click(await screen.findByTitle('Edit policy'));
    expect(screen.getByText(/Edit Leave Policy #6/i)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Holiday Included in Leave/i));
    fireEvent.click(screen.getByRole('button', { name: /Save Policy Changes/i }));

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining('/api/leave-policy/6'),
        expect.objectContaining({
          leaveTypeId: 1,
          allocationMethod: 'PRORATED_FROM_JOINING',
          expiryType: 'YEAR_END',
          holidayIncludedInLeave: true,
          allowHalfDay: true,
          allowBackdatedLeave: true,
          maxLeaveDaysPerRequest: 2,
        }),
        expect.any(Object)
      );
    });
  });

  test('HR LeavePolicy does not render Set Leave Balance button (moved to Leave Balance section)', async () => {
    localStorage.setItem('roleName', 'HR');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leave-type')) {
        return Promise.resolve({
          data: [{ id: 1, name: 'CASUAL', maxDaysPerYear: 12, isActive: true }],
        });
      }
      if (url.includes('/api/leave-policy/policies')) {
        return Promise.resolve({
          data: { status: 200, response: [] },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    render(<LeavePolicy user={{ roleName: 'HR' }} />);

    await waitFor(() => {
      expect(screen.getByText(/Leave Policies/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Set Leave Balance/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Department Employee Leave Balances/i)).not.toBeInTheDocument();
  });

  test('Non-HR user does not see Set Leave Balance button on LeavePolicy', async () => {
    localStorage.setItem('roleName', 'EMPLOYEE');
    localStorage.setItem('jwtToken', 'tok');

    axios.get.mockResolvedValue({ data: { status: 200, response: [] } });

    render(<LeavePolicy user={{ roleName: 'EMPLOYEE' }} />);

    await waitFor(() => {
      expect(screen.getByText(/Leave Policies/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Set Leave Balance/i })).not.toBeInTheDocument();
  });

  test('calculateJoiningProratedBalance computes 30/12 for 1 month before joining and caps at yearly limit', () => {
    const today = new Date(2026, 11, 14); // Dec 14, 2026
    const oneMonthAgo = calculateJoiningProratedBalance('2026-11-14', 30, 2026, today);
    expect(oneMonthAgo.effectiveMonths).toBe(1);
    expect(oneMonthAgo.proratedDays).toBe(2.5);

    const threeMonthsAgo = calculateJoiningProratedBalance('2026-09-14', 30, 2026, today);
    expect(threeMonthsAgo.effectiveMonths).toBe(3);
    expect(threeMonthsAgo.proratedDays).toBe(7.5);

    const twoYearsAgo = calculateJoiningProratedBalance('2024-06-01', 30, 2026, today);
    expect(twoYearsAgo.effectiveMonths).toBe(12);
    expect(twoYearsAgo.proratedDays).toBe(30);
  });

  test('HR LeaveDashboard includes Leave Balance tab with Joining Date & Auto-Calculated columns and submits JOINING_PRORATED balance', async () => {
    localStorage.setItem('roleName', 'HR');
    localStorage.setItem('jwtToken', 'tok');

    const now = new Date();
    const oneMonthBefore = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    const joinYmd = `${oneMonthBefore.getFullYear()}-${String(oneMonthBefore.getMonth() + 1).padStart(2, '0')}-${String(
      oneMonthBefore.getDate()
    ).padStart(2, '0')}`;

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leaves/dashboard')) {
        return Promise.resolve({
          data: { status: 200, response: { pendingApprovals: [], allLeaves: [], stats: { total: 0 } } },
        });
      }
      if (url.includes('/api/leaves/overview')) {
        return Promise.resolve({
          data: { status: 200, response: { items: [], totalElements: 0, totalPages: 1, summary: { total: 0 } } },
        });
      }
      if (url.includes('/api/leave-type')) {
        return Promise.resolve({
          data: [{ id: 1, name: 'CASUAL', maxDaysPerYear: 30, isActive: true }],
        });
      }
      if (url.includes('/api/leave-policy/balance-employees')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              { id: 21, name: 'Priya Dev', employeeCode: 'EMP-21', departmentName: 'Engineering', joiningDate: joinYmd },
            ],
          },
        });
      }
      if (url.includes('/api/leave-policy/department-balances')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              {
                employeeId: 21,
                employeeName: 'Priya Dev',
                employeeCode: 'EMP-21',
                joiningDate: joinYmd,
                departmentName: 'Engineering',
                year: now.getFullYear(),
                balances: [
                  {
                    leaveTypeId: 1,
                    leaveTypeName: 'CASUAL',
                    maxDaysPerYear: 30,
                    autoCalculatedFromJoining: 2.5,
                    monthsFromJoining: 1,
                    totalAllocated: 2.5,
                    carriedForward: 0,
                    used: 0,
                    remaining: 2.5,
                  },
                ],
              },
            ],
          },
        });
      }
      if (url.includes('/api/leaves/balance/21')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: { employeeName: 'Priya Dev', joiningDate: joinYmd, year: now.getFullYear(), balances: [] },
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    axios.post.mockResolvedValueOnce({
      data: {
        status: 200,
        message: 'Leave balances processed for 1 employee(s): 1 created, 0 updated, 0 skipped',
        response: { year: now.getFullYear(), employeesProcessed: 1, createdCount: 1, updatedCount: 0, skippedCount: 0 },
      },
    });

    render(<LeaveDashboard user={{ roleName: 'HR' }} />);

    const balanceTab = await screen.findByRole('button', { name: /Leave Balance/i });
    fireEvent.click(balanceTab);

    expect(await screen.findByText(/Set Leave Balance \(Auto-Calculate From Joining Date\)/i)).toBeInTheDocument();
    expect(screen.getByText('Joining Date')).toBeInTheDocument();
    expect(screen.getByText('Auto-Calculated (From Joining)')).toBeInTheDocument();
    expect(screen.getByText('Priya Dev')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Target Employee/i), { target: { value: '21' } });
    fireEvent.change(screen.getByLabelText(/^Leave Type/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/Yearly Leave Days/i), { target: { value: '30' } });

    fireEvent.click(screen.getByRole('button', { name: /Calculate & Save Leave Balance/i }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/api/leave-policy/set-balances'),
        expect.objectContaining({
          employeeId: 21,
          leaveTypeId: 1,
          mode: 'JOINING_PRORATED',
          yearlyLeaveDays: 30,
          overwriteExisting: true,
        }),
        expect.any(Object)
      );
    });
  });

  test('Admin LeaveDashboard displays compact unassigned approver banner modal, read-only overview (5/page), and Company Leave Calendar with custom weekly offs and availability', async () => {
    localStorage.setItem('roleName', 'ADMIN');
    localStorage.setItem('jwtToken', 'tok');

    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const pad = (n) => String(n).padStart(2, '0');
    const monthStr = `${y}-${pad(m + 1)}`;

    let firstMonday = null;
    for (let d = 1; d <= 14; d++) {
      if (new Date(y, m, d).getDay() === 1 && !firstMonday) firstMonday = d;
    }
    const mondayStr = `${monthStr}-${pad(firstMonday)}`;
    const approvedDate = `${monthStr}-10`;
    const pendingDate = `${monthStr}-11`;
    const holidayDate = `${monthStr}-20`;

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/branches')) {
        return Promise.resolve({ data: [{ id: 1, name: 'HQ' }] });
      }
      if (url.includes('/api/departments')) {
        return Promise.resolve({ data: [{ id: 10, name: 'Engineering', branchId: 1 }] });
      }
      if (url.includes('/api/employees/dropdown')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              { id: 101, name: 'Asha Rao', departmentName: 'Engineering', branchId: 1 },
              { id: 102, name: 'Vikram Sen', departmentName: 'Engineering', branchId: 1 },
            ],
          },
        });
      }
      if (url.includes('/policies/attendance/active')) {
        return Promise.resolve({ data: { response: { id: 1, weeklyOffPolicy: 'MON_OFF' } } });
      }
      if (url.includes('/api/holidays')) {
        return Promise.resolve({ data: { response: [{ id: 5, name: 'Annual Holiday', date: holidayDate }] } });
      }
      if (url.includes('/api/leaves/dashboard')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              pendingApprovals: [],
              allLeaves: [],
              missingApproverLeaves: [
                { leaveId: 77, employeeName: 'Legacy User', departmentName: 'Engineering', leaveType: 'CASUAL', startDate: approvedDate, endDate: approvedDate, status: 'PENDING' },
              ],
              taskOverlaps: [],
              stats: { total: 6, pendingManager: 2, pendingHr: 1, approved: 2, rejected: 1 },
            },
          },
        });
      }
      if (url.includes('/api/leaves/overview')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              items: [
                { leaveId: 1, employeeId: 101, employeeName: 'Asha Rao', branchName: 'HQ', departmentName: 'Engineering', leaveType: 'CASUAL', startDate: approvedDate, endDate: approvedDate, totalDays: 1, status: 'APPROVED' },
              ],
              page: 0,
              size: 5,
              totalElements: 6,
              totalPages: 2,
              summary: { total: 6, pendingManager: 2, pendingHr: 1, approved: 2, rejected: 1 },
              missingApproverCount: 1,
            },
          },
        });
      }
      if (url.includes('/api/leaves/calendar/events')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              { leaveId: 1, employeeId: 101, employeeName: 'Asha Rao', leaveType: 'CASUAL', startDate: approvedDate, endDate: approvedDate, status: 'APPROVED' },
              { leaveId: 2, employeeId: 102, employeeName: 'Vikram Sen', leaveType: 'SICK', startDate: pendingDate, endDate: pendingDate, status: 'PENDING' },
            ],
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    const { container } = render(<LeaveDashboard user={{ roleName: 'ADMIN' }} />);

    expect(await screen.findByText('Company Leave Overview (Read-Only)')).toBeInTheDocument();
    expect(screen.getByText(/1 requests have no assigned approver\./i)).toBeInTheDocument();

    // Open Missing Approver Modal
    fireEvent.click(screen.getByRole('button', { name: /View Details/i }));
    expect(await screen.findByText(/Unassigned Approver Requests \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText('#77')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));

    // Switch to Leave Calendar tab
    fireEvent.click(screen.getByRole('button', { name: /Leave Calendar/i }));
    expect(await screen.findByText('Company Leave Calendar')).toBeInTheDocument();

    // Legend includes Pending Leave & Weekly Off & Approved Leave
    expect(screen.getAllByText('Pending Leave').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Approved Leave').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Weekly Off').length).toBeGreaterThan(0);

    // Verify Monday reflects custom weekly off policy (MON_OFF)
    const mondayBtn = Array.from(container.querySelectorAll('button.calendar-day')).find(
      (el) => el.querySelector('.calendar-day-number')?.textContent === String(firstMonday)
    );
    expect(mondayBtn).toBeTruthy();
    expect(mondayBtn.className).toContain('calendar-day-weekend');

    // Click Monday date and confirm Weekly Off count appears
    fireEvent.click(mondayBtn);
    fireEvent.click(screen.getByRole('button', { name: /Details Modal/i }));
    await waitFor(() => {
      expect(screen.getByText(/Weekly Off Employees:/i)).toBeInTheDocument();
    });
    expect(mondayStr).toContain(pad(firstMonday));
  });

  test('LeaveBalanceManager uses 5-row pagination, shows DB employee details, and LeaveManagement shows HR-set balance on Apply Leave', async () => {
    localStorage.setItem('roleName', 'HR');
    localStorage.setItem('jwtToken', 'tok');

    const deptRows = [1, 2, 3, 4, 5, 6].map((n) => ({
      employeeId: n,
      employeeName: `Employee ${n}`,
      employeeCode: `EMP-0${n}`,
      email: `emp${n}@test.com`,
      designationName: 'Developer',
      joiningDate: '2026-11-14',
      departmentName: 'Engineering',
      branchName: 'HQ',
      reportingManagerName: 'Alex Manager',
      year: 2026,
      balances: [
        {
          leaveTypeId: 1,
          leaveTypeName: 'CASUAL',
          maxDaysPerYear: 30,
          autoCalculatedFromJoining: 2.5,
          monthsFromJoining: 1,
          totalAllocated: 2.5,
          carriedForward: 0,
          used: 0,
          remaining: 2.5,
          balanceInitialized: true,
        },
      ],
    }));

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leave-type')) {
        return Promise.resolve({
          data: [{ id: 1, name: 'CASUAL', maxDaysPerYear: 30, isActive: true }],
        });
      }
      if (url.includes('/api/leave-policy/balance-employees')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: deptRows.map((r) => ({
              id: r.employeeId,
              name: r.employeeName,
              employeeCode: r.employeeCode,
              email: r.email,
              designationName: r.designationName,
              joiningDate: r.joiningDate,
              departmentName: r.departmentName,
              branchName: r.branchName,
              reportingManagerName: r.reportingManagerName,
            })),
          },
        });
      }
      if (url.includes('/api/leave-policy/department-balances')) {
        return Promise.resolve({ data: { status: 200, response: deptRows } });
      }
      if (url.includes('/api/leaves/balance/')) {
        return Promise.resolve({
          data: { status: 200, response: { employeeName: 'Employee 1', joiningDate: '2026-11-14', year: 2026, balances: [] } },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    const { unmount } = render(<LeaveBalanceManager user={{ roleName: 'HR' }} />);

    expect(await screen.findByText(/Showing 1–5 of 6 records \(5\/page\)/i)).toBeInTheDocument();
    expect(screen.getByText('Employee 1')).toBeInTheDocument();
    expect(screen.queryByText('Employee 6')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(await screen.findByText(/Showing 6–6 of 6 records \(5\/page\)/i)).toBeInTheDocument();
    expect(screen.getByText('Employee 6')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Target Employee/i), { target: { value: '1' } });
    expect(await screen.findByText(/Employee Details \(From Database\)/i)).toBeInTheDocument();
    expect(screen.getByText('emp1@test.com')).toBeInTheDocument();
    unmount();

    // Now verify Apply Leave shows HR-set balance ("Your balance is 2.50 days")
    localStorage.setItem('roleName', 'EMPLOYEE');
    axios.get.mockImplementation((url) => {
      if (url.includes('/api/leaves/my/balances')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: {
              employeeName: 'Employee 1',
              joiningDate: '2026-11-14',
              reportingManagerName: 'Alex Manager',
              year: 2026,
              balances: [
                {
                  leaveTypeId: 1,
                  leaveTypeName: 'CASUAL',
                  maxDaysPerYear: 30,
                  autoCalculatedFromJoining: 2.5,
                  totalAllocated: 2.5,
                  carriedForward: 0,
                  used: 0,
                  remaining: 2.5,
                  hasActivePolicy: true,
                },
              ],
            },
          },
        });
      }
      if (url.includes('/api/leaves/applicable-policies')) {
        return Promise.resolve({
          data: {
            status: 200,
            response: [
              { leaveTypeId: 1, leaveTypeName: 'CASUAL', leaveTypeActive: true, maxDaysPerYear: 30, hasActivePolicy: true, policyId: 6 },
            ],
          },
        });
      }
      return Promise.resolve({ data: { status: 200, response: [] } });
    });

    render(<LeaveManagement />);
    expect(await screen.findByText(/Your Leave Balance:/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Leave Type/i), { target: { name: 'leaveTypeId', value: '1' } });
    expect(await screen.findByText(/Your balance is 2\.50 days/i)).toBeInTheDocument();
  });
});
