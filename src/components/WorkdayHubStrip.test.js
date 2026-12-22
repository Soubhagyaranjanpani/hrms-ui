import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import WorkdayHubStrip from './WorkdayHubStrip';
import { STORAGE_KEYS } from '../config/api.config';

jest.mock(
  'react-router-dom',
  () => ({
    useNavigate: () => jest.fn(),
  }),
  { virtual: true }
);

describe('WorkdayHubStrip', () => {
  const origFetch = global.fetch;

  beforeEach(() => {
    localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, 'test-token');
  });

  afterEach(() => {
    global.fetch = origFetch;
    localStorage.clear();
  });

  test('renders connected status across Attendance, Leave, and Tasks using existing endpoints', async () => {
    global.fetch = jest.fn((url) => {
      if (String(url).includes('/api/attendance/check-in-eligibility')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              response: {
                eligible: false,
                status: 'ON_LEAVE',
                nextWorkingDate: '2026-12-24',
                message: 'You are on approved leave today.',
              },
            }),
        });
      }
      if (String(url).includes('/api/tasks/deadline-extensions/pending')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ response: [{ id: 1 }, { id: 2 }] }),
        });
      }
      return Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
    });

    render(<WorkdayHubStrip activeModule="task" />);

    await waitFor(() => {
      expect(screen.getByText('On Leave')).toBeInTheDocument();
      expect(screen.getByText('Next: 2026-12-24')).toBeInTheDocument();
      expect(screen.getByText('Approved Leave')).toBeInTheDocument();
      expect(screen.getByText('2 Extensions')).toBeInTheDocument();
    });
  });

  test('gracefully renders defaults when backend endpoints fail', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('Network error')));

    render(<WorkdayHubStrip activeModule="attendance" />);

    await waitFor(() => {
      expect(screen.getByText('Today’s Shift')).toBeInTheDocument();
      expect(screen.getByText('Availability')).toBeInTheDocument();
      expect(screen.getByText('Work & Deadlines')).toBeInTheDocument();
      expect(screen.getByText('Check Status')).toBeInTheDocument();
    });
  });
});
