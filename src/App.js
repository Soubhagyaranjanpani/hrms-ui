














import React, { useState, useEffect, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap/dist/js/bootstrap.bundle.min.js';
import './styles/global.css';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Employees from './pages/Employees';
import Attendance from './pages/Attendance';
import Payroll from './pages/Payroll';
import SalaryStructure from './pages/SalaryStructure';
import LeaveManagement from './Leave/LeaveManagement';
import Recruitment from './pages/Recruitment';
import Training from './pages/Training';
import Documents from './pages/Documents';
import PayrollDashboard from './pages/PayrollDashboard';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import Layout from './components/Layout';
import Branch from './Masters/Branch';
import Department from './Masters/Department';
import Role from './Masters/Role';
import Designation from './Masters/Designation';
import AttendancePolicy from './pages/AttendancePolicy';
import AttendanceDashboard from './pages/AttendanceDashboard';
import AttendanceSummary from './pages/AttendanceSummary';
import AttendanceReport from './pages/AttendanceReport';
import RosterManagement from './pages/RosterManagement';
import MyRoster from './pages/MyRoster';
import Profile from './pages/Profile';
import ChatBot from './components/ChatBot';
import SalaryConfig from './pages/SalaryConfigPage';
import EmployeeGrade from './pages/EmployeeGradePage';
import Certification from './pages/Certification';
import CreateServiceBook from './pages/CreateServiceBook';
import AppointmentDetail from './pages/AppointmentDetail';
import ConfirmationDetails from './pages/ConfirmationDetails';
import PromotionHistory from './pages/PromotionHistory';
import TransferHistory from './pages/TransferHistory';
import DeputationManagement from './pages/DeputationManagement';
import PayRevisionHistory from './pages/PayRevisionHistory';
import DisciplinaryRecords from './pages/DisciplinaryRecords';
import AwardsHistory from './pages/AwardsHistory';
import TrainingHistory from './pages/TrainingHistory';
import Retirement from './pages/Retirement';
import Timeline from './pages/Timeline';
import DocumentsRepository from './pages/DocumentsRepository';
import ServiceBookHistory from './pages/ServiceBookHistory';
import AuditTrail from './pages/AuditTrail';
import ServicebookReport from './pages/ServicebookReport';
import EmployeeDesignation from './pages/EmployeeDesignation';
import EmployeeskillMaster from './pages/EmployeeSkillMaster';
import DocumentsAction from './pages/DocumentsAction';
import SourceMaster from './Masters/Recruitment/SourceMaster';
import InterviewType from './Masters/Recruitment/InterviewType';
import InterviewRound from './Masters/Recruitment/InterviewRound';
import CandidateStatus from './Masters/Recruitment/CandidateStatus';
import RejectionReason from './Masters/Recruitment/RejectionReason';
import OfferStatus from './Masters/Recruitment/OfferStatus';
import SkillMaster from './Masters/Recruitment/SkillMaster';
import NoticePeriod from './Masters/Recruitment/NoticePeriod';
import InterviewPanel from './Masters/Recruitment/InterviewPanel';
import JobLocation from './Masters/Recruitment/JobLocation';
import { ToastContainer } from './components/Toast';
import { STORAGE_KEYS, getValidJwtToken } from './config/api.config';
import ApprovedLeaves from './Leave/ApproveRejectLeave';
import LeavePolicy from './Leave/LeavePolicy';
import LeaveBalanceManager from './Leave/LeaveBalanceManager';
import LeaveCalendar from './Leave/LeaveCalendar';
import LeaveDashboard from './Leave/LeaveDashboard';
import HolidayManagement from './Leave/HolidayManagement';
import Skills from './Masters/Skills';
import LeaveTypes from './Masters/Leave';
import DeviceManagement from './pages/DeviceManagement';
import DeviceConfiguration from './pages/DeviceConfiguration';
import DeviceBranchMapping from './pages/DeviceBranchMapping';
import EmployeeDeviceMapping from './pages/EmployeeDeviceMapping';
import AttendanceSynchronize from './pages/AttendanceSynchronize';
import AttendanceExceptions from './pages/AttendanceExceptions';
import DeviceAuditTrail from './pages/DeviceAuditTrail';
import DeviceHealthDashboard from './pages/DeviceHealthDashboard';
import SynchronizationDashboard from './pages/SynchronizationDashboard';
import Country from './Masters/Country';
import State from './Masters/State';
import City from './Masters/City';
import WorkMode from './Masters/WorkMode';
import LoanApplicationForm from './Loan_Advance/LoanApplicationForm';
import { BiCurrentLocation } from 'react-icons/bi';
import MyLoans from './Loan_Advance/MyLoan';
import LoanApproval from './Loan_Advance/Loan _Approval';
import ClientSiteWork from './pages/ClientSiteWork';

const TaskWorkspacePage = lazy(() => import('./modules/task/TaskWorkspacePage'));
const TaskProgressDashboard = lazy(() => import('./modules/task/pages/TaskProgressDashboard'));
const PerformanceDashboard = lazy(() => import('./modules/task/pages/PerformanceDashboard'));
const CreateTask = lazy(() => import('./Task/CreateTask'));
const TaskDetail = lazy(() => import('./Task/TaskDetail'));
const DailyWorkDashboard = lazy(() => import('./Task/DailyWorkDashboard'));
const StartPerformanceReview = lazy(() => import('./Task/StartPerformanceReview'));



function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // ✅ Use the same keys that Login.jsx saves
    const token = getValidJwtToken();
    const userJson = localStorage.getItem(STORAGE_KEYS.USER_DATA);  // 'userData'

    if (token && userJson) {
      try {
        const userData = JSON.parse(userJson);
        setIsAuthenticated(true);
        setCurrentUser(userData);
      } catch (error) {
        console.error('Error parsing user data:', error);
        clearSession();
      }
    } else {
      if (localStorage.getItem(STORAGE_KEYS.JWT_TOKEN) || userJson) {
        clearSession();
      } else {
        setIsAuthenticated(false);
        setCurrentUser(null);
      }
    }

    setLoading(false);
  }, []);

  const clearSession = () => {
    // ✅ Remove every key we store — no key left behind
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
    [
      'roleName',
      'role',
      'userRole',
      'employee_joining_date',
      'hrms_today_punches',
      'hrms_attendance_logs',
      'hrms_current_user_shift_override'
    ].forEach((key) => localStorage.removeItem(key));
    setIsAuthenticated(false);
    setCurrentUser(null);
  };

  const handleLogin = (userData) => {
    setIsAuthenticated(true);
    setCurrentUser(userData);
  };

  const handleLogout = () => {
    clearSession();
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <Router>
      <ToastContainer />
      <ChatBot user={currentUser} />
      <Routes>
        <Route
          path="/login"
          element={!isAuthenticated ? <Login onLogin={handleLogin} /> : <Navigate to="/dashboard" replace />}
        />
        <Route
          path="/"
          element={isAuthenticated ? <Layout user={currentUser} onLogout={handleLogout} /> : <Navigate to="/login" replace />}
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard user={currentUser} />} />
          <Route path="employees" element={<Employees user={currentUser} />} />
          <Route path="attendance" element={<Attendance user={currentUser} />} />
          <Route path="payroll" element={<Payroll user={currentUser} />} />
          <Route path="salary-structure" element={<SalaryStructure user={currentUser} />} />
          <Route path="payroll-dashboard" element={<PayrollDashboard user={currentUser} />} />
          <Route path="leaves" element={<LeaveManagement user={currentUser} />} />
          <Route path="performance" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading performance…</div>}><PerformanceDashboard user={currentUser} /></Suspense>} />
          <Route path="Performance" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading performance…</div>}><PerformanceDashboard user={currentUser} /></Suspense>} />
          <Route path="training" element={<Training user={currentUser} />} />
          <Route path="documents" element={<Documents user={currentUser} />} />
          <Route path="reports" element={<Reports user={currentUser} />} />
          <Route path="settings" element={<Settings user={currentUser} />} />
          <Route path="branch" element={<Branch user={currentUser} />} />
          <Route path="department" element={<Department user={currentUser} />} />
          <Route path="role" element={<Role user={currentUser} />} />
          <Route path="designation" element={<Designation user={currentUser} />} />
          <Route path="attendance-policy" element={<AttendancePolicy user={currentUser} />} />
          <Route path="attendance-dashboard" element={<AttendanceDashboard user={currentUser} />} />
          <Route path="attendance-summary" element={<AttendanceSummary user={currentUser} />} />
          <Route path="attendance-report" element={<AttendanceReport user={currentUser} />} />
          <Route path="roster-management" element={<RosterManagement user={currentUser} />} />
          <Route path="my-shift" element={<MyRoster user={currentUser} />} />
          <Route path="MyShift" element={<MyRoster user={currentUser} />} />
          <Route path="my-roster" element={<MyRoster user={currentUser} />} />
          <Route path="MyRoster" element={<MyRoster user={currentUser} />} />
          <Route path="profile" element={<Profile user={currentUser} />} />
          <Route path="approvedLeaves" element={<ApprovedLeaves user={currentUser} />} />
          <Route path="leavePolicy" element={<LeavePolicy user={currentUser} />} />
          <Route path="leaveBalance" element={<LeaveBalanceManager user={currentUser} />} />
          <Route path="leaveCalendar" element={<LeaveCalendar user={currentUser} />} />
          <Route path="LeaveDashboard" element={<LeaveDashboard user={currentUser} />} />
          <Route path="holidays" element={<HolidayManagement user={currentUser} />} />
          <Route path="tasks" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}><TaskWorkspacePage user={currentUser} defaultTab="list" /></Suspense>} />
          <Route path="tasks/overview" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}><TaskWorkspacePage user={currentUser} defaultTab="overview" /></Suspense>} />
          <Route path="tasks/board" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}><TaskWorkspacePage user={currentUser} defaultTab="board" /></Suspense>} />
          <Route path="tasks/calendar" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}><TaskWorkspacePage user={currentUser} defaultTab="calendar" /></Suspense>} />
          <Route path="tasks/my" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}><TaskWorkspacePage user={currentUser} defaultTab="my" /></Suspense>} />
          <Route path="tasks/reports" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}><TaskWorkspacePage user={currentUser} defaultTab="reports" /></Suspense>} />
          <Route path="TaskDashboard" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}><TaskWorkspacePage user={currentUser} defaultTab="overview" /></Suspense>} />
          <Route path="CreateTask" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading…</div>}><CreateTask user={currentUser} /></Suspense>} />
          <Route path="TaskList" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}><TaskWorkspacePage user={currentUser} defaultTab="list" /></Suspense>} />
          <Route path="TaskCalendar" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading calendar…</div>}><TaskWorkspacePage user={currentUser} defaultTab="calendar" /></Suspense>} />
          <Route path="TaskDetail" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading task…</div>}><TaskDetail user={currentUser} /></Suspense>} />
          <Route path="DailyWork" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading daily work…</div>}><DailyWorkDashboard user={currentUser} /></Suspense>} />
          <Route path="TaskProgress" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading progress…</div>}><TaskProgressDashboard user={currentUser} /></Suspense>} />
          <Route path="PerformanceReview" element={<Suspense fallback={<div style={{ padding: 24 }}>Loading…</div>}><StartPerformanceReview user={currentUser} /></Suspense>} />
          <Route path="skills" element={<Skills user={currentUser} />} />
          <Route path="leave" element={<LeaveTypes user={currentUser} />} />
          <Route path="certification" element={<Certification user={currentUser} />} />
          <Route path="CreateServiceBook" element={<CreateServiceBook user={currentUser} />} />
          <Route path="AppointmentDetail" element={<AppointmentDetail user={currentUser} />} />
          <Route path="ConfirmationDetails" element={<ConfirmationDetails user={currentUser} />} />
          <Route path="PromotionHistory" element={<PromotionHistory user={currentUser} />} />
          <Route path="TransferHistory" element={<TransferHistory user={currentUser} />} />
          <Route path="DeputationManagement" element={<DeputationManagement user={currentUser} />} />
          <Route path="PayRevisionHistory" element={<PayRevisionHistory user={currentUser} />} />
          <Route path="DisciplinaryRecords" element={<DisciplinaryRecords user={currentUser} />} />
          <Route path="AwardsHistory" element={<AwardsHistory user={currentUser} />} />
          <Route path="TrainingHistory" element={<TrainingHistory user={currentUser} />} />
          <Route path="Retirement" element={<Retirement user={currentUser} />} />
          <Route path="Timeline" element={<Timeline user={currentUser} />} />
          <Route path="DocumentsRepository" element={<DocumentsRepository user={currentUser} />} />
          <Route path="ServiceBookHistory" element={<ServiceBookHistory user={currentUser} />} />
          <Route path="AuditTrail" element={<AuditTrail user={BiCurrentLocation} />} />
          <Route path="ServicebookReport" element={<ServicebookReport user={currentUser} />} />
          <Route path="EmployeeDesignation" element={<EmployeeDesignation user={currentUser} />} />
          <Route path="EmployeeSkillMaster" element={<EmployeeskillMaster user={currentUser} />} />
          <Route path="DocumentsAction" element={<DocumentsAction user={currentUser} />} />
          <Route path="SalaryConfig" element={<SalaryConfig user={currentUser} />} />
          <Route path="EmployeeGrade" element={<EmployeeGrade user={currentUser} />} />
          <Route path="reports" element={<Reports user={currentUser} />} />
          <Route path="SourceMaster" element={<SourceMaster user={currentUser} />} />
          <Route path="InterviewType" element={<InterviewType user={currentUser} />} />
          <Route path="InterviewRound" element={<InterviewRound user={currentUser} />} />
          <Route path="CandidateStatus" element={<CandidateStatus user={currentUser} />} />
          <Route path="RejectionReason" element={<RejectionReason user={currentUser} />} />
          <Route path="OfferStatus" element={<OfferStatus user={currentUser} />} />
          <Route path="NoticePeriod" element={<NoticePeriod user={currentUser} />} />
          <Route path="SkillMaster" element={<SkillMaster user={currentUser} />} />
          <Route path="InterviewPanel" element={<InterviewPanel user={currentUser} />} />
          <Route path="JobLocation" element={<JobLocation user={currentUser} />} />
          <Route path="DeviceManagement" element={<DeviceManagement user={currentUser} />} />
          <Route path="DeviceConfiguration" element={<DeviceConfiguration user={currentUser} />} />
          <Route path="DeviceBranchMapping" element={<DeviceBranchMapping user={currentUser} />} />
          <Route path="EmployeeDeviceMapping" element={<EmployeeDeviceMapping user={currentUser} />} />
          <Route path="AttendanceSynchronize" element={<AttendanceSynchronize user={currentUser} />} />
          <Route path="AttendanceExceptions" element={<AttendanceExceptions user={currentUser} />} />
          <Route path="DeviceHealthDashboard" element={<DeviceHealthDashboard user={currentUser} />} />
          <Route path="DeviceAuditTrail" element={<DeviceAuditTrail user={currentUser} />} />
          <Route path="SynchronizationDashboard" element={<SynchronizationDashboard user={currentUser} />} />
          <Route path="Country" element={<Country user={currentUser} />} />
          <Route path="State" element={<State user={currentUser} />} />
          <Route path="City" element={<City user={currentUser} />} />
          <Route path="WorkMode" element={<WorkMode user={currentUser} />} />
          <Route path="LoanApplicationForm" element={<LoanApplicationForm user={currentUser} />} />
          <Route path="MyLoan" element={<MyLoans user={currentUser} />} />
          <Route path="LoanApproval" element={<LoanApproval user={currentUser} />} />
          <Route path="client-site-work" element={<ClientSiteWork user={currentUser} />} />
          <Route path="ClientSiteWork" element={<ClientSiteWork user={currentUser} />} />
          <Route path="client-site-verification" element={<ClientSiteWork user={currentUser} />} />
          <Route path="client-verification" element={<ClientSiteWork user={currentUser} />} />
          <Route path="ClientVerification" element={<ClientSiteWork user={currentUser} />} />
          <Route path="client-site-approvals" element={<ClientSiteWork user={currentUser} defaultTab="approvals" />} />
        </Route>
      </Routes>
    </Router>
  );
}

export default App;






