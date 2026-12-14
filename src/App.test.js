import { render, screen } from '@testing-library/react';
import App from './App';

jest.mock(
  'react-router-dom',
  () => ({
    BrowserRouter: ({ children }) => <div>{children}</div>,
    Routes: ({ children }) => <div>{children}</div>,
    Route: ({ element }) => element || null,
    Navigate: () => null,
    useNavigate: () => jest.fn(),
    useLocation: () => ({ pathname: '/login', state: null }),
    NavLink: ({ children }) => <span>{children}</span>,
    Link: ({ children }) => <span>{children}</span>,
    Outlet: () => null,
  }),
  { virtual: true }
);

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: jest.fn(() => Promise.resolve({ data: {} })),
    post: jest.fn(() => Promise.resolve({ data: {} })),
    put: jest.fn(() => Promise.resolve({ data: {} })),
    patch: jest.fn(() => Promise.resolve({ data: {} })),
    delete: jest.fn(() => Promise.resolve({ data: {} })),
    create: jest.fn(() => ({ get: jest.fn(), post: jest.fn() })),
  },
}));

jest.mock('chart.js', () => ({
  Chart: { register: jest.fn() },
  ArcElement: {},
  BarElement: {},
  CategoryScale: {},
  LinearScale: {},
  PointElement: {},
  LineElement: {},
  Title: {},
  Tooltip: {},
  Legend: {},
  Filler: {},
}));

jest.mock('react-chartjs-2', () => ({
  Doughnut: () => null,
  Bar: () => null,
  Line: () => null,
  Pie: () => null,
}));

test('renders HRMS login experience when unauthenticated', () => {
  localStorage.clear();
  render(<App />);
  expect(screen.getByText(/Smart Workforce Portal/i)).toBeInTheDocument();
});
