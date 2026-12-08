import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import axios from 'axios';
import ClientSiteWork from './ClientSiteWork';
import {
  scopeStoredRecordsForRole,
  isRecordOwnedByUser,
  isEmployeeUnderHr,
} from './clientSiteScope';
import { STORAGE_KEYS } from '../config/api.config';

jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
}));

const sampleEmployees = [
  {
    id: 1,
    name: 'Admin User',
    email: 'admin@corp.com',
    employeeCode: 'EMP-1',
    roleName: 'Admin',
    branchId: 10,
    branchName: 'Mumbai',
    departmentId: 100,
    departmentName: 'Management',
  },
  {
    id: 2,
    name: 'HR Mumbai',
    email: 'hrmumbai@corp.com',
    employeeCode: 'EMP-2',
    roleName: 'Hr',
    branchId: 10,
    branchName: 'Mumbai',
    departmentId: 101,
    departmentName: 'HR',
  },
  {
    id: 3,
    name: 'Alice Employee',
    email: 'alice@corp.com',
    employeeCode: 'EMP-3',
    roleName: 'Employee',
    branchId: 10,
    branchName: 'Mumbai',
    departmentId: 102,
    departmentName: 'Engineering',
  },
  {
    id: 4,
    name: 'Bob Employee',
    email: 'bob@corp.com',
    employeeCode: 'EMP-4',
    roleName: 'Employee',
    branchId: 20,
    branchName: 'Delhi',
    departmentId: 202,
    departmentName: 'Engineering',
  },
];

const allSubmissionsFixture = [
  {
    id: 101,
    employeeId: 3,
    submittedBy: 'alice@corp.com',
    submittedByName: 'Alice Employee',
    employeeCode: 'EMP-3',
    roleName: 'Employee',
    branchId: 10,
    branch: 'Mumbai',
    departmentId: 102,
    department: 'Engineering',
    clientName: 'Acme Corp',
    siteLocation: 'Mumbai BKC',
    purposeDescription: 'Client deployment',
    dates: ['2026-12-08'],
    status: 'PENDING_VERIFICATION',
  },
  {
    id: 102,
    employeeId: 4,
    submittedBy: 'bob@corp.com',
    submittedByName: 'Bob Employee',
    employeeCode: 'EMP-4',
    roleName: 'Employee',
    branchId: 20,
    branch: 'Delhi',
    departmentId: 202,
    department: 'Engineering',
    clientName: 'Beta Ltd',
    siteLocation: 'Delhi CyberHub',
    purposeDescription: 'Onsite support',
    dates: ['2026-12-08'],
    status: 'APPROVED',
    reviewedBy: 'hrdelhi@corp.com',
  },
];

describe('ClientSiteWork role visibility and approval permissions', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, 'test-jwt');
    jest.clearAllMocks();
  });

  test('scope helpers strictly isolate Employee, HR, and Admin records', () => {
    const empCtx = { role: 'EMPLOYEE', employeeId: '3', username: 'alice@corp.com', email: 'alice@corp.com' };
    const hrCtx = {
      role: 'HR',
      employeeId: '2',
      username: 'hrmumbai@corp.com',
      email: 'hrmumbai@corp.com',
      branchId: 10,
      branchName: 'Mumbai',
      departmentId: 101,
      departmentName: 'HR',
    };
    const adminCtx = { role: 'ADMIN', employeeId: '1', username: 'admin@corp.com', email: 'admin@corp.com' };

    const missingSubmitter = { id: 999, clientName: 'Ghost Corp', status: 'PENDING_VERIFICATION' };
    expect(isRecordOwnedByUser(missingSubmitter, empCtx)).toBe(false);

    const empScoped = scopeStoredRecordsForRole([...allSubmissionsFixture, missingSubmitter], empCtx);
    expect(empScoped.map((r) => r.id)).toEqual([101]);

    expect(isEmployeeUnderHr(allSubmissionsFixture[0], hrCtx)).toBe(true);
    expect(isEmployeeUnderHr(allSubmissionsFixture[1], hrCtx)).toBe(false);
    const hrScoped = scopeStoredRecordsForRole(allSubmissionsFixture, hrCtx);
    expect(hrScoped.map((r) => r.id)).toEqual([101]);

    const adminScoped = scopeStoredRecordsForRole(allSubmissionsFixture, adminCtx);
    expect(adminScoped.map((r) => r.id)).toEqual([101, 102]);
  });

  test('Individual Employee sees only own submissions and no approval tabs or buttons', async () => {
    localStorage.setItem(STORAGE_KEYS.ROLE, 'Employee');
    localStorage.setItem(STORAGE_KEYS.EMPLOYEE_ID, '3');
    localStorage.setItem(STORAGE_KEYS.USERNAME, 'alice@corp.com');
    // Seed localStorage with another employee's record to ensure no leakage
    localStorage.setItem('hrms_client_verifications', JSON.stringify(allSubmissionsFixture));

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/employees')) {
        return Promise.resolve({ data: { response: { content: sampleEmployees } } });
      }
      if (url.includes('/api/employee-profile/full/')) {
        return Promise.resolve({ data: { response: sampleEmployees[2] } });
      }
      if (url.includes('/api/employee-verification/my')) {
        return Promise.resolve({ data: [allSubmissionsFixture[0]] });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(<ClientSiteWork user={{ id: 3, email: 'alice@corp.com', role: 'Employee' }} />);

    await waitFor(() => {
      expect(screen.getByText(/My Submissions \(1\)/i)).toBeInTheDocument();
    });

    expect(screen.queryByText(/Pending Approvals/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/All Submissions/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText(/My Submissions \(1\)/i));

    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    expect(screen.queryByText('Beta Ltd')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reject/i })).not.toBeInTheDocument();
  });

  test('HR sees only her employees submissions and can approve or reject requests', async () => {
    localStorage.setItem(STORAGE_KEYS.ROLE, 'Hr');
    localStorage.setItem(STORAGE_KEYS.EMPLOYEE_ID, '2');
    localStorage.setItem(STORAGE_KEYS.USERNAME, 'hrmumbai@corp.com');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/employees')) {
        return Promise.resolve({ data: { response: { content: sampleEmployees } } });
      }
      if (url.includes('/api/employee-profile/full/')) {
        return Promise.resolve({ data: { response: sampleEmployees[1] } });
      }
      if (url.includes('/api/employee-verification/requests')) {
        return Promise.resolve({ data: [allSubmissionsFixture[0]] });
      }
      if (url.includes('/api/employee-verification/my')) {
        return Promise.resolve({ data: [] });
      }
      if (url.includes('/api/employee-verification/pending-count')) {
        return Promise.resolve({ data: { pendingCount: 1 } });
      }
      return Promise.resolve({ data: [] });
    });

    axios.put.mockResolvedValue({ data: { requestId: 101, status: 'APPROVED' } });

    render(<ClientSiteWork user={{ id: 2, email: 'hrmumbai@corp.com', role: 'Hr' }} />);

    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    expect(screen.queryByText('Beta Ltd')).not.toBeInTheDocument();

    const approveBtn = screen.getByRole('button', { name: /^Approve$/i });
    expect(approveBtn).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Reject$/i })).toBeInTheDocument();

    fireEvent.click(approveBtn);
    fireEvent.click(await screen.findByRole('button', { name: /Confirm Approval/i }));

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining('/api/employee-verification/review/101'),
        expect.objectContaining({ decision: 'APPROVE' }),
        expect.any(Object)
      );
    });
  });

  test('Admin sees all submissions read-only without Approve or Reject actions', async () => {
    localStorage.setItem(STORAGE_KEYS.ROLE, 'Admin');
    localStorage.setItem(STORAGE_KEYS.EMPLOYEE_ID, '1');
    localStorage.setItem(STORAGE_KEYS.USERNAME, 'admin@corp.com');

    axios.get.mockImplementation((url) => {
      if (url.includes('/api/employees')) {
        return Promise.resolve({ data: { response: { content: sampleEmployees } } });
      }
      if (url.includes('/api/employee-profile/full/')) {
        return Promise.resolve({ data: { response: sampleEmployees[0] } });
      }
      if (url.includes('/api/employee-verification/all')) {
        return Promise.resolve({ data: allSubmissionsFixture });
      }
      if (url.includes('/api/employee-verification/my')) {
        return Promise.resolve({ data: [] });
      }
      if (url.includes('/api/employee-verification/pending-count')) {
        return Promise.resolve({ data: { pendingCount: 1 } });
      }
      return Promise.resolve({ data: [] });
    });

    render(<ClientSiteWork user={{ id: 1, email: 'admin@corp.com', role: 'Admin' }} defaultTab="approvals" />);

    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Beta Ltd')).toBeInTheDocument();
    expect(screen.getByText(/HR: hrdelhi@corp\.com/i)).toBeInTheDocument();
    expect(screen.getByText(/Awaiting HR action/i)).toBeInTheDocument();

    expect(screen.queryByText(/Pending Approvals/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Reject$/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /View/i }).length).toBe(2);
  });

  test('skips /api/employee-verification/my when token is missing or expired and avoids repeated calls on profile load or 401', async () => {
    // 1. Missing token: never calls /api/employee-verification/my
    localStorage.removeItem(STORAGE_KEYS.JWT_TOKEN);
    localStorage.setItem(STORAGE_KEYS.ROLE, 'Employee');
    localStorage.setItem(STORAGE_KEYS.EMPLOYEE_ID, '3');
    localStorage.setItem(STORAGE_KEYS.USERNAME, 'alice@corp.com');
    localStorage.setItem('hrms_client_verifications', JSON.stringify([allSubmissionsFixture[0]]));

    const { unmount } = render(<ClientSiteWork user={{ id: 3, email: 'alice@corp.com', role: 'Employee' }} />);
    await waitFor(() => {
      expect(screen.getByText(/My Submissions \(1\)/i)).toBeInTheDocument();
    });
    expect(axios.get).not.toHaveBeenCalled();
    unmount();

    // 2. Expired JWT: never calls /api/employee-verification/my
    const expiredPayload = btoa(JSON.stringify({ sub: 'alice@corp.com', exp: Math.floor(Date.now() / 1000) - 60 }));
    localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, `hdr.${expiredPayload}.sig`);
    const { unmount: unmountExpired } = render(<ClientSiteWork user={{ id: 3, email: 'alice@corp.com', role: 'Employee' }} />);
    await waitFor(() => {
      expect(screen.getByText(/My Submissions \(1\)/i)).toBeInTheDocument();
    });
    expect(axios.get).not.toHaveBeenCalled();
    unmountExpired();

    // 3. Valid token that receives 401 stops retrying on subsequent focus/sync events
    const validPayload = btoa(JSON.stringify({ sub: 'alice@corp.com', exp: Math.floor(Date.now() / 1000) + 3600 }));
    localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, `hdr.${validPayload}.sig`);
    axios.get.mockImplementation((url) => {
      if (url.includes('/api/employee-verification/my')) {
        return Promise.reject({ response: { status: 401 } });
      }
      if (url.includes('/api/employees')) {
        return Promise.resolve({ data: { response: { content: sampleEmployees } } });
      }
      if (url.includes('/api/employee-profile/full/')) {
        return Promise.resolve({ data: { response: sampleEmployees[2] } });
      }
      return Promise.resolve({ data: [] });
    });

    const { unmount: unmount401 } = render(<ClientSiteWork user={{ id: 3, email: 'alice@corp.com', role: 'Employee' }} />);
    await waitFor(() => {
      const myCalls = axios.get.mock.calls.filter(([u]) => u.includes('/api/employee-verification/my'));
      expect(myCalls).toHaveLength(1);
    });

    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('hrms_client_verification_updated'));

    await waitFor(() => {
      const myCalls = axios.get.mock.calls.filter(([u]) => u.includes('/api/employee-verification/my'));
      expect(myCalls).toHaveLength(1);
    });
    unmount401();
  });
});
