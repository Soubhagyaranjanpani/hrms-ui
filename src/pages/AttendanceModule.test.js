import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import axios from 'axios';
import {
  isBackendBusinessFailure,
  extractBackendErrorMessage,
  computeElapsedDuration,
  evaluateShiftTimingRules,
  parseDateYMD,
  DEFAULT_SHIFT_SYSTEM_SETTINGS,
  getTodayDateYMD,
  computeWorkingDaysStats
} from '../utils/rosterUtils';
import AttendanceExceptionManagement from './AttendanceExceptions';
import AttendanceSynchronization from './AttendanceSynchronize';
import ShiftPunchWidget from '../components/ShiftPunchWidget';
import AttendanceSummary from './AttendanceSummary';
import AttendanceDashboard from './AttendanceDashboard';
import MyAttendance from './Attendance';
import AttendancePolicy from './AttendancePolicy';
import RosterManagement from './RosterManagement';
import { API_ENDPOINTS } from '../config/api.config';

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn()
  }
}));

jest.mock(
  'react-router-dom',
  () => ({
    useNavigate: () => jest.fn(),
    useLocation: () => ({ pathname: '/attendance' }),
    MemoryRouter: ({ children }) => <div>{children}</div>
  }),
  { virtual: true }
);

jest.mock('chart.js', () => ({
  Chart: { register: jest.fn() },
  ArcElement: {},
  CategoryScale: {},
  LinearScale: {},
  BarElement: {},
  Tooltip: {},
  Legend: {}
}));

jest.mock('react-chartjs-2', () => ({
  Doughnut: () => <div data-testid="attendance-doughnut-chart" />,
  Bar: () => <div data-testid="attendance-bar-chart" />
}));

const testUser = {
  id: 101,
  employeeId: 101,
  name: 'Arup Panda',
  email: 'arup@company.com',
  roleName: 'Employee'
};

describe('Enterprise Attendance Integration & Zero-Dummy Verification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('jwtToken', 'test-jwt-token');
    localStorage.setItem('employeeId', '101');
    localStorage.setItem('username', 'arup@company.com');
  });

  test('rosterUtils detects backend business FAILURE even on HTTP 200 and parses error messages', () => {
    expect(isBackendBusinessFailure({ statuss: 'FAILURE', message: 'Already checked in' })).toBe(true);
    expect(isBackendBusinessFailure({ status: 'FAILURE', message: 'Outside check-in window' })).toBe(true);
    expect(isBackendBusinessFailure({ statuss: 'SUCCESS', message: 'Checked in' })).toBe(false);
    expect(
      extractBackendErrorMessage(
        { response: { data: { message: 'Holiday attendance blocked' } } },
        'Fallback'
      )
    ).toBe('Holiday attendance blocked');
  });

  test('computeElapsedDuration calculates exact live duration and overnight check-out span', () => {
    const today = '2026-12-08';
    const live = computeElapsedDuration('09:00:00', null, new Date(2026, 11, 8, 11, 30, 0), today);
    expect(live).not.toBeNull();
    expect(live.formatted).toBe('02h 30m 00s');
    expect(live.hoursFloat).toBe(2.5);

    const overnight = computeElapsedDuration('22:00:00', '06:00:00', new Date(2026, 11, 8, 7, 0, 0), today);
    expect(overnight.formatted).toBe('08h 00m 00s');
    expect(overnight.hoursFloat).toBe(8);
  });

  test('parseDateYMD parses dates in local calendar without UTC day shift & aligns policy defaults', () => {
    const parsed = parseDateYMD('2026-03-01T14:20:00');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(2);
    expect(parsed.getDate()).toBe(1);
    expect(DEFAULT_SHIFT_SYSTEM_SETTINGS.checkInBeforeMinutes).toBe(60);
    expect(DEFAULT_SHIFT_SYSTEM_SETTINGS.enforceCheckOutAfterShift).toBe(false);
  });

  test('AttendanceExceptions and AttendanceSynchronize contain zero dummy data', () => {
    const { container: excContainer } = render(<AttendanceExceptionManagement />);
    expect(excContainer.textContent).not.toContain('Rahul Sharma');
    expect(excContainer.textContent).not.toContain('EMP001');
    expect(screen.getByText(/No attendance exceptions available/i)).toBeInTheDocument();

    const { container: syncContainer } = render(<AttendanceSynchronization />);
    expect(syncContainer.textContent).not.toContain('DEV-001');
    expect(syncContainer.textContent).not.toContain('Main Gate Scanner');
    expect(screen.getByText(/No sync logs available/i)).toBeInTheDocument();
  });

  test('ShiftPunchWidget disables check-in on HOLIDAY status from dashboard and respects backend business failure', async () => {
    const todayStr = getTodayDateYMD();
    axios.get.mockImplementation((url) => {
      if (url.includes('/shifts/my-shift')) {
        return Promise.resolve({
          data: {
            response: {
              code: 'GS',
              name: 'General Shift',
              startTime: '09:00:00',
              endTime: '18:00:00',
              durationHours: 9,
              breakMinutes: 60,
              graceMinutes: 15,
              isActive: true
            }
          }
        });
      }
      if (url.includes('/shifts/settings')) {
        return Promise.resolve({
          data: {
            response: { checkInBeforeMinutes: 30, enforceCheckOutAfterShift: false, checkOutGraceMinutes: 0 }
          }
        });
      }
      if (url.includes('/attendance/my')) {
        return Promise.resolve({ data: { response: [] } });
      }
      if (url.includes('/attendance/dashboard')) {
        return Promise.resolve({
          data: {
            response: [{ date: todayStr, status: 'HOLIDAY', workingHours: 0 }]
          }
        });
      }
      return Promise.resolve({ data: { response: [] } });
    });

    render(<ShiftPunchWidget user={testUser} />);

    await waitFor(() => {
      expect(screen.getByText(/Today's calendar status is HOLIDAY/i)).toBeInTheDocument();
    });

    const checkInBtn = screen.getByRole('button', { name: /Check In/i });
    expect(checkInBtn).toBeDisabled();
  });

  test('ShiftPunchWidget removes bloated General Shift panel, shows compact Mark Attendance & assigned shift, and handles HTTP 200 statuss=FAILURE', async () => {
    const todayStr = getTodayDateYMD();
    const now = new Date();
    const checkInTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

    let checkedIn = false;
    axios.get.mockImplementation((url) => {
      if (url.includes('/shifts/my-shift')) {
        return Promise.resolve({
          data: {
            response: {
              code: 'GS',
              name: 'General Shift',
              startTime: '00:01:00',
              endTime: '23:59:00',
              durationHours: 9,
              breakMinutes: 60,
              graceMinutes: 15,
              isActive: true
            }
          }
        });
      }
      if (url.includes('/shifts/settings')) {
        return Promise.resolve({
          data: {
            response: { checkInBeforeMinutes: 30, enforceCheckOutAfterShift: false, checkOutGraceMinutes: 0 }
          }
        });
      }
      if (url.includes('/attendance/my')) {
        return Promise.resolve({
          data: {
            response: checkedIn
              ? [{ id: 55, date: todayStr, checkIn: checkInTime, checkOut: null, status: 'PRESENT', workingHours: 0 }]
              : []
          }
        });
      }
      if (url.includes('/attendance/dashboard')) {
        return Promise.resolve({ data: { response: [] } });
      }
      return Promise.resolve({ data: { response: [] } });
    });

    axios.post.mockResolvedValueOnce({
      status: 200,
      data: { statuss: 'FAILURE', message: 'Outside allowed punch window' }
    });

    const { container } = render(<ShiftPunchWidget user={testUser} />);

    const checkInBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: /Check In/i });
      expect(btn).not.toBeDisabled();
      return btn;
    });

    expect(screen.getByText(/Mark Attendance/i)).toBeInTheDocument();
    expect(container.textContent).toMatch(/Shift:\s*General Shift/i);
    expect(screen.queryByText(/Live Working Timer/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Current Standard Time/i)).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(checkInBtn);
    });

    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/On Duty \(Checked In\)/i)).not.toBeInTheDocument();

    // Now simulate a valid backend check-in state and trigger sync event
    checkedIn = true;
    await act(async () => {
      window.dispatchEvent(new Event('hrms_attendance_updated'));
    });

    await waitFor(() => {
      expect(screen.getByText(/On Duty \(Checked In\)/i)).toBeInTheDocument();
    });
  });

  test('AttendanceSummary displays real backend counts, assigned shift badge, Chart.js analytics, and retry banner on error', async () => {
    axios.get.mockImplementation((url) => {
      if (url.includes('/shifts/my-shift')) {
        return Promise.resolve({
          data: {
            response: {
              code: 'GS',
              name: 'General Shift',
              startTime: '09:00:00',
              endTime: '18:00:00',
              isActive: true
            }
          }
        });
      }
      if (url.includes('/attendance/summary')) {
        return Promise.resolve({
          data: {
            response: {
              presentDays: 18,
              absentDays: 1,
              leaveDays: 2,
              halfDays: 1,
              totalWorkingHours: 162.5
            }
          }
        });
      }
      return Promise.resolve({ data: { response: [] } });
    });

    const { container } = render(<AttendanceSummary user={testUser} />);

    await waitFor(() => {
      expect(screen.getByText('162.5')).toBeInTheDocument();
      const kpiValues = Array.from(container.querySelectorAll('.as-kpi-value')).map((el) => el.textContent);
      expect(kpiValues).toContain('18');
      expect(kpiValues).toContain('22');
      expect(screen.getByText(/Shift:\s*General Shift/i)).toBeInTheDocument();
      expect(screen.getByTestId('attendance-doughnut-chart')).toBeInTheDocument();
    });

    const comparisonToggle = screen.getByRole('button', { name: /Working Days Comparison/i });
    expect(comparisonToggle).toHaveAttribute('aria-expanded', 'false');
    await act(async () => {
      fireEvent.click(comparisonToggle);
    });
    expect(comparisonToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('attendance-bar-chart')).toBeInTheDocument();

    axios.get.mockRejectedValueOnce({ response: { data: { message: 'Summary service unavailable' } } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));
    });

    await waitFor(() => {
      expect(screen.getAllByText(/Summary service unavailable/i).length).toBeGreaterThanOrEqual(2);
      expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
    });
  });

  test('AttendanceDashboard renders safely without activeShift crash and syncs /summary KPI totals', async () => {
    axios.get.mockImplementation((url) => {
      if (url.includes('/shifts/my-shift')) {
        return Promise.resolve({ data: { response: null } });
      }
      if (url.includes('/attendance/summary')) {
        return Promise.resolve({
          data: {
            response: { presentDays: 14, halfDays: 2, leaveDays: 1, absentDays: 0, totalWorkingHours: 130 }
          }
        });
      }
      return Promise.resolve({ data: { response: [] } });
    });

    const { container } = render(<AttendanceDashboard user={testUser} />);

    await waitFor(() => {
      expect(screen.getByText(/No shift assigned for today/i)).toBeInTheDocument();
      expect(screen.getByText(/Not Assigned/i)).toBeInTheDocument();
      expect(screen.getAllByText('14').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByTestId('attendance-doughnut-chart')).toBeInTheDocument();
    });

    // Calendar & Breakdown start collapsed; clicking Attendance Calendar toggle button opens both panels
    const dashCalToggle = screen.getByRole('button', { name: /Attendance Calendar/i });
    expect(dashCalToggle).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelectorAll('.ad-panel').length).toBe(0);
    await act(async () => {
      fireEvent.click(dashCalToggle);
    });
    expect(dashCalToggle).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelectorAll('.ad-panel').length).toBe(2);
    expect(screen.getByTestId('attendance-bar-chart')).toBeInTheDocument();
  });

  test('MyAttendance paginates strictly 5 rows per page, excludes PENDING future rows, shows shift badge & computes full-month working days', async () => {
    const records12 = Array.from({ length: 12 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, '0');
      return {
        id: idx + 1,
        date: `2026-12-${day}`,
        checkIn: '09:05:00',
        checkOut: '17:35:00',
        workingHours: 8.5,
        overtimeHours: 0,
        status: idx === 11 ? 'HALF_DAY' : 'PRESENT'
      };
    });

    const dashWithPending = [
      ...records12.map((r) => ({ date: r.date, status: r.status, workingHours: r.workingHours })),
      { date: '2026-12-25', status: 'HOLIDAY', workingHours: 0 },
      { date: '2026-12-26', status: 'WEEKEND', workingHours: 0 },
      { date: '2026-12-30', status: 'PENDING', workingHours: 0 }
    ];

    axios.get.mockImplementation((url) => {
      if (url.includes('/shifts/my-shift')) {
        return Promise.resolve({
          data: {
            response: { code: 'GS', name: 'General Shift', startTime: '09:00:00', endTime: '18:00:00', isActive: true }
          }
        });
      }
      if (url.includes('/attendance/summary')) {
        return Promise.resolve({
          data: { response: { presentDays: 11, absentDays: 0, leaveDays: 0, halfDays: 1, totalWorkingHours: 102 } }
        });
      }
      if (url.includes('/attendance/dashboard')) {
        return Promise.resolve({ data: { response: dashWithPending } });
      }
      if (url.includes('/attendance/my')) {
        return Promise.resolve({ data: { response: records12 } });
      }
      return Promise.resolve({ data: { response: null } });
    });

    const { container } = render(<MyAttendance user={testUser} />);

    // Page 1: 5 latest non-PENDING records (2026-12-26, 2026-12-25, 2026-12-12, 2026-12-11, 2026-12-10)
    await waitFor(() => {
      expect(screen.getAllByText('Holiday').length).toBeGreaterThan(0);
      expect(screen.getByText(/Shift: General Shift/i)).toBeInTheDocument();
      expect(screen.getByText('2026-12-26')).toBeInTheDocument();
      expect(screen.getByText('2026-12-10')).toBeInTheDocument();
    });

    const hasPaginationText = (expectedRegex) =>
      screen.getByText((_, node) => node?.tagName?.toLowerCase() === 'span' && expectedRegex.test(node.textContent || ''));

    // Open Attendance History animated panel first to inspect pagination controls
    const histToggle = screen.getByRole('tab', { name: /Attendance History/i });
    expect(histToggle).toHaveAttribute('aria-expanded', 'false');
    await act(async () => {
      fireEvent.click(histToggle);
    });
    expect(histToggle).toHaveAttribute('aria-expanded', 'true');

    expect(container.querySelectorAll('tbody tr').length).toBe(5);
    expect(screen.queryByText('2026-12-09')).not.toBeInTheDocument();
    expect(screen.queryByText('2026-12-30')).not.toBeInTheDocument();
    expect(hasPaginationText(/Showing 1–5 of 14 records.*Page 1 of 3/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Previous$/i })).toBeDisabled();

    // Switching to Attendance Calendar opens calendar panel and closes history
    const calToggle = screen.getByRole('tab', { name: /Attendance Calendar/i });
    expect(calToggle).toHaveAttribute('aria-expanded', 'false');

    await act(async () => {
      fireEvent.click(calToggle);
    });
    expect(calToggle).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('.animated-panel-shell.is-open')).toBeTruthy();

    // Future scheduled WEEKEND (2026-12-26) & HOLIDAY (2026-12-25) still show on calendar, while future PENDING (30) stays neutral
    expect(container.querySelector('.calendar-day-weekend[title*="Weekly Off"] .calendar-day-indicator')).toBeTruthy();
    expect(container.querySelector('.calendar-day-holiday[title*="Holiday"] .calendar-day-indicator')).toBeTruthy();
    expect(container.querySelector('.calendar-day-future .calendar-day-indicator')).toBeFalsy();

    // Re-open Attendance History to test pagination controls
    await act(async () => {
      fireEvent.click(histToggle);
    });
    expect(histToggle).toHaveAttribute('aria-expanded', 'true');

    // Next -> Page 2 (5 rows: 2026-12-09 down to 2026-12-05)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
    });
    expect(container.querySelectorAll('tbody tr').length).toBe(5);
    expect(screen.getByText('2026-12-09')).toBeInTheDocument();
    expect(screen.getByText('2026-12-05')).toBeInTheDocument();
    expect(hasPaginationText(/Showing 6–10 of 14 records.*Page 2 of 3/i)).toBeInTheDocument();

    // Next -> Page 3 (4 rows: 2026-12-04 down to 2026-12-01; Next disabled)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
    });
    expect(container.querySelectorAll('tbody tr').length).toBe(4);
    expect(screen.getByText('2026-12-01')).toBeInTheDocument();
    expect(hasPaginationText(/Showing 11–14 of 14 records.*Page 3 of 3/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Next$/i })).toBeDisabled();

    // Changing status filter resets back to Page 1 (and shows matching filter count)
    const statusSelect = container.querySelectorAll('select')[2];
    expect(statusSelect).toBeTruthy();
    await act(async () => {
      fireEvent.change(statusSelect, { target: { value: 'half_day' } });
    });
    expect(container.querySelectorAll('tbody tr').length).toBe(1);
    expect(hasPaginationText(/Showing 1–1 of 1 records.*Page 1 of 1/i)).toBeInTheDocument();

    // Full-month workingStats unit assertion (excludes HOLIDAY & WEEKEND, keeps elapsed <= today)
    const statsResult = computeWorkingDaysStats({
      dashboardRecords: dashWithPending,
      myRecords: records12,
      summaryData: { presentDays: 11, halfDays: 1, leaveDays: 0, absentDays: 0, totalWorkingHours: 102 },
      month: 12,
      year: 2026,
      todayYMD: '2026-12-12'
    });
    expect(statsResult.scheduledWorkingDays).toBe(13);
    expect(statsResult.elapsedWorkingDays).toBe(12);
    expect(statsResult.holidaysCount).toBe(1);
    expect(statsResult.weeklyOffsCount).toBe(1);
  });

  test('ShiftPunchWidget sends valid check-in and check-out requests matching backend AttendanceController contracts', async () => {
    const todayStr = getTodayDateYMD();
    let stage = 'INITIAL';

    axios.get.mockImplementation((url) => {
      if (url.includes('/shifts/my-shift')) {
        return Promise.resolve({
          data: {
            response: {
              code: 'GS',
              name: 'General Shift',
              startTime: '00:01:00',
              endTime: '00:02:00',
              durationHours: 9,
              breakMinutes: 60,
              graceMinutes: 15,
              isActive: true
            }
          }
        });
      }
      if (url.includes('/shifts/settings')) {
        return Promise.resolve({
          data: {
            response: { checkInBeforeMinutes: 30, enforceCheckOutAfterShift: false, checkOutGraceMinutes: 0 }
          }
        });
      }
      if (url.includes('/attendance/my')) {
        if (stage === 'CHECKED_IN') {
          return Promise.resolve({
            data: { response: [{ id: 88, date: todayStr, checkIn: '09:00:00', checkOut: null, status: 'PRESENT', workingHours: 0 }] }
          });
        }
        if (stage === 'CHECKED_OUT') {
          return Promise.resolve({
            data: { response: [{ id: 88, date: todayStr, checkIn: '09:00:00', checkOut: '18:00:00', status: 'PRESENT', workingHours: 8.0 }] }
          });
        }
        return Promise.resolve({ data: { response: [] } });
      }
      return Promise.resolve({ data: { response: [] } });
    });

    axios.post.mockImplementation((url) => {
      if (url.includes('/attendance/check-in')) {
        stage = 'CHECKED_IN';
        return Promise.resolve({ status: 200, data: { statuss: 'SUCCESS', message: 'Checked in successfully' } });
      }
      if (url.includes('/attendance/check-out')) {
        stage = 'CHECKED_OUT';
        return Promise.resolve({ status: 200, data: { statuss: 'SUCCESS', message: 'Checked out successfully' } });
      }
      return Promise.resolve({ status: 200, data: {} });
    });

    render(<ShiftPunchWidget user={testUser} />);

    const checkInBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: /Check In/i });
      expect(btn).not.toBeDisabled();
      return btn;
    });

    await act(async () => {
      fireEvent.click(checkInBtn);
    });

    expect(axios.post).toHaveBeenCalledWith(
      API_ENDPOINTS.CHECK_IN,
      null,
      expect.objectContaining({
        params: { shiftCode: 'GS' },
        headers: expect.objectContaining({ Authorization: 'Bearer test-jwt-token' })
      })
    );

    const checkOutBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: /Check Out/i });
      expect(btn).not.toBeDisabled();
      return btn;
    });

    await act(async () => {
      fireEvent.click(checkOutBtn);
    });

    expect(axios.post).toHaveBeenCalledWith(
      API_ENDPOINTS.CHECK_OUT,
      null,
      expect.objectContaining({
        params: { shiftCode: 'GS' },
        headers: expect.objectContaining({ Authorization: 'Bearer test-jwt-token' })
      })
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Check Out/i })).toBeDisabled();
      expect(screen.getByText(/06:00 PM/i)).toBeInTheDocument();
    });
  });

  test('AttendancePolicy restricts modifications to Admin, grants HR read-only view, and denies Employee', async () => {
    const activePolicyPayload = {
      id: 10,
      name: 'Standard Shift Policy',
      shiftStart: '09:00:00',
      shiftEnd: '18:00:00',
      graceMinutes: 15,
      halfDayThresholdHours: 4,
      fullDayHours: 8,
      allowOvertime: true,
      isActive: true,
      checkInBeforeMinutes: 60,
      enforceCheckOutAfterShift: false,
      checkOutGraceMinutes: 10,
      breakMinutes: 60,
      isNightShift: false,
      shiftCode: 'GS',
      weeklyOffPolicy: 'SAT_SUN'
    };

    const mockFetch = jest.fn((url) => {
      if (url === API_ENDPOINTS.GET_ACTIVE_POLICY) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ response: activePolicyPayload })
        });
      }
      if (url === API_ENDPOINTS.UPDATE_POLICY(10)) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ response: { id: 10, name: 'Standard Shift Policy', isActive: true } })
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ response: [] })
      });
    });
    const origFetch = global.fetch;
    global.fetch = mockFetch;

    try {
      // 1. Employee -> Access Restricted
      localStorage.setItem('role', 'Employee');
      const { unmount: unmountEmp } = render(<AttendancePolicy user={{ ...testUser, roleName: 'Employee' }} />);
      await waitFor(() => {
        expect(screen.getByText(/Access Restricted/i)).toBeInTheDocument();
      });
      unmountEmp();

      // 2. HR -> Read-Only View (cannot create or edit)
      localStorage.setItem('role', 'Hr');
      const { unmount: unmountHr } = render(<AttendancePolicy user={{ ...testUser, roleName: 'Hr' }} />);
      await waitFor(() => {
        expect(screen.getByText(/Standard Shift Policy/i)).toBeInTheDocument();
        expect(screen.getByText(/HR Read-Only Mode/i)).toBeInTheDocument();
      });
      expect(screen.queryByRole('button', { name: /Edit Active Policy/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /New Policy/i })).not.toBeInTheDocument();
      unmountHr();

      // 3. Admin -> Full Edit & Backend Sync
      localStorage.setItem('role', 'Admin');
      render(<AttendancePolicy user={{ ...testUser, roleName: 'Admin' }} />);

      const editBtn = await waitFor(() => screen.getByRole('button', { name: /Edit Active Policy/i }));
      await act(async () => {
        fireEvent.click(editBtn);
      });

      const saveBtn = await waitFor(() => screen.getByRole('button', { name: /Save & Bind to All Subsystems/i }));
      await act(async () => {
        fireEvent.click(saveBtn);
      });

      await waitFor(() => {
        const updateCall = mockFetch.mock.calls.find(([u, opts]) => u === API_ENDPOINTS.UPDATE_POLICY(10) && opts?.method === 'PUT');
        expect(updateCall).toBeTruthy();
        const body = JSON.parse(updateCall[1].body);
        expect(body).toEqual(
          expect.objectContaining({
            name: 'Standard Shift Policy',
            shiftStart: '09:00:00',
            shiftEnd: '18:00:00',
            checkInBeforeMinutes: 60,
            enforceCheckOutAfterShift: false,
            weeklyOffPolicy: 'SAT_SUN',
            shiftCode: 'GS'
          })
        );
        const settingsCall = mockFetch.mock.calls.find(([u, opts]) => u === API_ENDPOINTS.UPDATE_SHIFT_SETTINGS && opts?.method === 'POST');
        expect(settingsCall).toBeTruthy();
      });
    } finally {
      global.fetch = origFetch;
    }
  });

  test('ShiftPunchWidget allows early checkout before shift end with Cancel/Confirm confirmation and displays backend status without override', async () => {
    const todayStr = getTodayDateYMD();
    let checkedOut = false;

    axios.get.mockImplementation((url) => {
      if (url.includes('/shifts/my-shift')) {
        return Promise.resolve({
          data: {
            response: {
              code: 'GS',
              name: 'General Shift',
              startTime: '00:01:00',
              endTime: '23:59:00',
              durationHours: 9,
              breakMinutes: 60,
              graceMinutes: 15,
              isActive: true
            }
          }
        });
      }
      if (url.includes('/shifts/settings')) {
        return Promise.resolve({
          data: {
            response: { checkInBeforeMinutes: 30, enforceCheckOutAfterShift: false, checkOutGraceMinutes: 0 }
          }
        });
      }
      if (url.includes('/attendance/my')) {
        return Promise.resolve({
          data: {
            response: [
              checkedOut
                ? { id: 91, date: todayStr, checkIn: '09:00:00', checkOut: '09:30:00', status: 'ABSENT', workingHours: 0.5, overtimeHours: 0 }
                : { id: 91, date: todayStr, checkIn: '09:00:00', checkOut: null, status: 'PRESENT', workingHours: 0, overtimeHours: 0 }
            ]
          }
        });
      }
      return Promise.resolve({ data: { response: [] } });
    });

    axios.post.mockImplementation((url) => {
      if (url.includes('/attendance/check-out')) {
        checkedOut = true;
        return Promise.resolve({ status: 200, data: { statuss: 'SUCCESS', message: 'Checked out successfully' } });
      }
      return Promise.resolve({ status: 200, data: {} });
    });

    render(<ShiftPunchWidget user={testUser} />);

    // Checkout button is unlocked immediately (no countdown lock)
    const checkOutBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: /Check Out/i });
      expect(btn).not.toBeDisabled();
      return btn;
    });
    expect(screen.queryByText(/Early departure request/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Locked until/i)).not.toBeInTheDocument();

    // First click -> shows confirmation dialog; Cancel aborts checkout API call
    await act(async () => {
      fireEvent.click(checkOutBtn);
    });
    expect(
      screen.getByText(/You are checking out before your scheduled shift ends\. Your attendance status will be calculated based on your actual working hours\. Do you want to continue\?/i)
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    });
    expect(axios.post).not.toHaveBeenCalled();

    // Second click -> Confirm Checkout triggers API and displays backend ABSENT status
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Check Out/i }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Confirm Checkout/i }));
    });

    expect(axios.post).toHaveBeenCalledWith(
      API_ENDPOINTS.CHECK_OUT,
      null,
      expect.objectContaining({ params: { shiftCode: 'GS' } })
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Check Out/i })).toBeDisabled();
      expect(screen.getByText(/^Absent$/i)).toBeInTheDocument();
      expect(screen.getByText(/09:30 AM/i)).toBeInTheDocument();
    });
  });

  test('RosterManagement grants full access to Admin and HR roles while denying Employee role', async () => {
    axios.get.mockResolvedValue({ data: { response: [] } });

    localStorage.setItem('role', 'Employee');
    const { unmount: unmountEmp } = render(<RosterManagement user={{ ...testUser, roleName: 'Employee' }} />);
    await waitFor(() => {
      expect(screen.getByText(/Access Denied/i)).toBeInTheDocument();
      expect(screen.getByText(/Access by Admin & HR Only/i)).toBeInTheDocument();
    });
    unmountEmp();

    localStorage.setItem('role', 'Admin');
    render(<RosterManagement user={{ ...testUser, roleName: 'Admin' }} />);
    await waitFor(() => {
      expect(screen.getByText(/Roster & Shift Management/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Assign$/i })).toBeInTheDocument();
    });
  });

  test('ShiftPunchWidget & timing engine enforce exact 60-minute check-in opening rule and show opening time notice', async () => {
    const sampleShift = { code: 'DAY10', name: 'Day Shift', startTime: '10:00', endTime: '18:30' };
    const r61Early = evaluateShiftTimingRules(sampleShift, new Date(2026, 11, 8, 8, 59, 0));
    expect(r61Early.canCheckIn).toBe(false);
    expect(r61Early.checkInWindowStartFormatted).toBe('09:00 AM');

    const r60Early = evaluateShiftTimingRules(sampleShift, new Date(2026, 11, 8, 9, 0, 0));
    expect(r60Early.canCheckIn).toBe(true);

    const currentHour = new Date().getHours();
    const futureHour = currentHour < 20 ? currentHour + 3 : 23;
    const endHour = (futureHour + 4) % 24;
    const futureStart = `${String(futureHour).padStart(2, '0')}:55:00`;
    const futureEnd = `${String(endHour).padStart(2, '0')}:55:00`;

    axios.get.mockImplementation((url) => {
      if (url.includes('/shifts/my-shift')) {
        return Promise.resolve({
          data: {
            response: {
              code: 'CUSTOM',
              name: 'Late Shift',
              startTime: futureStart,
              endTime: futureEnd,
              durationHours: 8,
              graceMinutes: 15,
              isActive: true
            }
          }
        });
      }
      if (url.includes('/shifts/settings')) {
        return Promise.resolve({ data: { response: { checkInBeforeMinutes: 60, enforceCheckOutAfterShift: false } } });
      }
      return Promise.resolve({ data: { response: [] } });
    });

    render(<ShiftPunchWidget user={testUser} />);

    if (currentHour < 20) {
      await waitFor(() => {
        expect(screen.getByText(/60 minutes before shift start/i)).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: /Check In/i })).toBeDisabled();
    } else {
      await waitFor(() => {
        expect(screen.getByText(/Shift:\s*Late Shift/i)).toBeInTheDocument();
      });
    }
  });
});
