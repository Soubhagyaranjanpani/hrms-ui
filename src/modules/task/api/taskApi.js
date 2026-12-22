import {
  BASE_URL,
  API_ENDPOINTS,
  getAuthHeaders,
  getMultipartAuthHeaders,
  extractArray,
} from '../../../config/api.config';
import {
  safeReadJson,
  parseApiError,
  unwrapResponse,
  notifyTaskDataChanged,
} from '../../../Task/taskAccess';

const TASKS_BASE = `${BASE_URL}/api/tasks`;

const request = async (url, options = {}) => {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
  });
  if (res.status === 204) {
    return null;
  }
  const data = await safeReadJson(res);
  if (!res.ok || (typeof data?.status === 'number' && data.status >= 400)) {
    const err = new Error(parseApiError(res, data, 'Task API request failed'));
    err.status = data?.status || res.status;
    err.payload = data;
    throw err;
  }
  return unwrapResponse(data);
};

const buildQuery = (params = {}) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '' || v === 'ALL') return;
    qs.append(k, String(v));
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
};

export const taskApi = {
  // List, Search, Pagination & Filtering
  async listPaged(params = {}, signal) {
    return request(`${TASKS_BASE}/paged${buildQuery(params)}`, { signal });
  },

  async listAll(params = {}, signal) {
    const res = await request(`${TASKS_BASE}${buildQuery(params)}`, { signal });
    return Array.isArray(res) ? res : extractArray(res);
  },

  async listMy(signal) {
    const res = await request(API_ENDPOINTS.GET_MY_TASKS, { signal });
    return Array.isArray(res) ? res : extractArray(res);
  },

  async getById(id, signal) {
    return request(API_ENDPOINTS.GET_TASK_BY_ID(id), { signal });
  },

  // Create, Update, Delete, Restore, Duplicate
  async create(payload) {
    const res = await request(API_ENDPOINTS.CREATE_TASK, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async update(id, payload) {
    const res = await request(API_ENDPOINTS.UPDATE_TASK(id), {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async deleteTask(id, permanent = false) {
    const res = await request(`${TASKS_BASE}/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' });
    notifyTaskDataChanged();
    return res;
  },

  async permanentlyDeleteTask(id) {
    const res = await request(`${TASKS_BASE}/${id}/permanent`, { method: 'DELETE' });
    notifyTaskDataChanged();
    return res;
  },

  async archiveTask(id) {
    const res = await request(`${TASKS_BASE}/${id}/archive`, { method: 'POST' });
    notifyTaskDataChanged();
    return res;
  },

  async unarchiveTask(id) {
    const res = await request(`${TASKS_BASE}/${id}/unarchive`, { method: 'POST' });
    notifyTaskDataChanged();
    return res;
  },

  async restore(id) {
    const res = await request(`${TASKS_BASE}/${id}/restore`, { method: 'POST' });
    notifyTaskDataChanged();
    return res;
  },

  async duplicate(id) {
    const res = await request(`${TASKS_BASE}/${id}/duplicate`, { method: 'POST' });
    notifyTaskDataChanged();
    return res;
  },

  // Bulk operations
  async bulkCreate(payload) {
    const res = await request(`${TASKS_BASE}/bulk`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async bulkAssign(payload) {
    const res = await request(`${TASKS_BASE}/bulk-assign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async bulkUpdate(payload) {
    const res = await request(`${TASKS_BASE}/bulk-update`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async bulkDelete(taskIds, permanent = false) {
    const res = await request(`${TASKS_BASE}/bulk-delete`, {
      method: 'POST',
      body: JSON.stringify({ taskIds, permanent }),
    });
    notifyTaskDataChanged();
    return res;
  },

  async bulkPermanentlyDelete(taskIds) {
    const res = await request(`${TASKS_BASE}/bulk-permanent-delete`, {
      method: 'POST',
      body: JSON.stringify({ taskIds, permanent: true }),
    });
    notifyTaskDataChanged();
    return res;
  },

  async emptyTrash() {
    const res = await request(`${TASKS_BASE}/trash`, { method: 'DELETE' });
    notifyTaskDataChanged();
    return res;
  },

  // Assignees & Assignment
  async getAssignableEmployees(arg) {
    const params = typeof arg === 'object' && arg !== null ? arg : { departmentId: arg };
    const res = await request(`${TASKS_BASE}/assignees${buildQuery(params)}`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async getTaskAssignees(taskId) {
    const res = await request(`${TASKS_BASE}/${taskId}/assignees`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async assign(taskId, payload) {
    const res = await request(`${TASKS_BASE}/${taskId}/assign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async reassign(taskId, payload) {
    const res = await request(`${TASKS_BASE}/${taskId}/reassign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  // Workflow transitions
  async updateStatus(taskId, status, progress) {
    const res = await request(API_ENDPOINTS.UPDATE_TASK_STATUS, {
      method: 'POST',
      body: JSON.stringify({ taskId, status, progress }),
    });
    notifyTaskDataChanged();
    return res;
  },

  async accept(id) {
    const res = await request(`${TASKS_BASE}/${id}/accept`, { method: 'POST' });
    notifyTaskDataChanged();
    return res;
  },

  async submit(id, payload = {}) {
    const res = await request(`${TASKS_BASE}/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async approve(id, payload = {}) {
    const res = await request(`${TASKS_BASE}/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async requestChanges(id, reason) {
    const res = await request(`${TASKS_BASE}/${id}/request-changes`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    notifyTaskDataChanged();
    return res;
  },

  async reject(id, reason) {
    const res = await request(`${TASKS_BASE}/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    notifyTaskDataChanged();
    return res;
  },

  // Subtasks
  async getSubtasks(parentId) {
    const res = await request(`${TASKS_BASE}/${parentId}/subtasks`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async createSubtask(parentId, payload) {
    const res = await request(API_ENDPOINTS.CREATE_SUBTASK(parentId), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  // Daily Reports
  async getDailyReports(taskId) {
    const res = await request(`${TASKS_BASE}/${taskId}/daily-reports`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async createDailyReport(taskId, payload) {
    const res = await request(`${TASKS_BASE}/${taskId}/daily-reports`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async updateDailyReport(reportId, payload) {
    const res = await request(`${TASKS_BASE}/daily-reports/${reportId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async submitDailyReport(reportId) {
    const res = await request(`${TASKS_BASE}/daily-reports/${reportId}/submit`, {
      method: 'POST',
    });
    notifyTaskDataChanged();
    return res;
  },

  async reviewDailyReport(reportId, payload) {
    const res = await request(`${TASKS_BASE}/daily-reports/${reportId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return res;
  },

  async deleteDailyReport(reportId) {
    const res = await request(`${TASKS_BASE}/daily-reports/${reportId}`, {
      method: 'DELETE',
    });
    notifyTaskDataChanged();
    return res;
  },

  async bulkDeleteDailyReports(reportIds) {
    const res = await request(`${TASKS_BASE}/daily-reports/bulk-delete`, {
      method: 'POST',
      body: JSON.stringify({ reportIds }),
    });
    notifyTaskDataChanged();
    return res;
  },

  async deleteAllDailyReports(params = {}) {
    const res = await request(`${TASKS_BASE}/daily-reports/all${buildQuery(params)}`, {
      method: 'DELETE',
    });
    notifyTaskDataChanged();
    return res;
  },

  // Submissions (final proof upload & review)
  async getSubmissions(taskId) {
    const res = await request(API_ENDPOINTS.GET_TASK_SUBMISSIONS(taskId));
    return Array.isArray(res) ? res : extractArray(res);
  },

  async deleteSubmission(submissionId) {
    const res = await request(`${TASKS_BASE}/submissions/${submissionId}`, {
      method: 'DELETE',
    });
    notifyTaskDataChanged();
    return res;
  },

  async bulkDeleteSubmissions(submissionIds) {
    const res = await request(`${TASKS_BASE}/submissions/bulk-delete`, {
      method: 'POST',
      body: JSON.stringify({ submissionIds }),
    });
    notifyTaskDataChanged();
    return res;
  },

  async deleteAllSubmissions(params = {}) {
    const res = await request(`${TASKS_BASE}/submissions/all${buildQuery(params)}`, {
      method: 'DELETE',
    });
    notifyTaskDataChanged();
    return res;
  },

  async submitProof(taskId, formData) {
    const res = await fetch(API_ENDPOINTS.SUBMIT_TASK_PROOF(taskId), {
      method: 'POST',
      headers: getMultipartAuthHeaders(),
      body: formData,
    });
    const data = await safeReadJson(res);
    if (!res.ok) {
      throw new Error(parseApiError(res, data, 'Submission failed'));
    }
    notifyTaskDataChanged();
    return unwrapResponse(data);
  },

  async reviewSubmission(submissionId, approved, comment) {
    const res = await request(API_ENDPOINTS.REVIEW_TASK_SUBMISSION(submissionId), {
      method: 'POST',
      body: JSON.stringify({ approved, comment }),
    });
    notifyTaskDataChanged();
    return res;
  },

  // Comments
  async getComments(taskId) {
    const res = await request(`${TASKS_BASE}/${taskId}/comments`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async addComment(taskId, comment, parentCommentId = null) {
    const res = await request(API_ENDPOINTS.ADD_COMMENT(taskId), {
      method: 'POST',
      body: JSON.stringify({ comment, parentCommentId }),
    });
    notifyTaskDataChanged();
    return res;
  },

  async editComment(commentId, comment) {
    return request(`${TASKS_BASE}/comments/${commentId}`, {
      method: 'PUT',
      body: JSON.stringify({ comment }),
    });
  },

  async deleteComment(commentId) {
    return request(`${TASKS_BASE}/comments/${commentId}`, { method: 'DELETE' });
  },

  // Activity & Checklists
  async getActivity(taskId) {
    const res = await request(`${TASKS_BASE}/${taskId}/activity`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async getChecklists(taskId) {
    const res = await request(`${TASKS_BASE}/${taskId}/checklists`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async createChecklist(taskId, title) {
    return request(`${TASKS_BASE}/${taskId}/checklists`, {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
  },

  async addChecklistItem(checklistId, title) {
    return request(`${TASKS_BASE}/checklists/${checklistId}/items`, {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
  },

  async toggleChecklistItem(itemId, isCompleted) {
    return request(`${TASKS_BASE}/checklist-items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted }),
    });
  },

  // Change requests
  async requestDeadlineChange(taskId, reason, requestedDeadline) {
    const res = await request(API_ENDPOINTS.SEND_CHANGE_REQ(taskId), {
      method: 'POST',
      body: JSON.stringify({ reason, requestedDeadline }),
    });
    notifyTaskDataChanged();
    return res;
  },

  async approveDeadlineChange(taskId) {
    const res = await request(API_ENDPOINTS.APPROVE_CHANGE(taskId), { method: 'POST' });
    notifyTaskDataChanged();
    return res;
  },

  async rejectDeadlineChange(taskId) {
    const res = await request(API_ENDPOINTS.REJECT_CHANGE(taskId), { method: 'POST' });
    notifyTaskDataChanged();
    return res;
  },

  // Dashboard, Calendar, Notifications, Saved Views, Reports
  async getDashboardOverview(params = {}, signal) {
    return request(`${TASKS_BASE}/dashboard/overview${buildQuery(params)}`, { signal });
  },

  async getDashboardSummary(params = {}, signal) {
    return request(`${TASKS_BASE}/dashboard/summary${buildQuery(params)}`, { signal });
  },

  async getDashboardWorkload(params = {}, signal) {
    const res = await request(`${TASKS_BASE}/dashboard/workload${buildQuery(params)}`, { signal });
    return Array.isArray(res) ? res : extractArray(res);
  },

  async getRecentActivity(limit = 15, params = {}, signal) {
    const res = await request(`${TASKS_BASE}/dashboard/recent-activity${buildQuery({ limit, ...params })}`, { signal });
    return Array.isArray(res) ? res : extractArray(res);
  },

  async getUpcomingDeadlines(days = 14, params = {}, signal) {
    const res = await request(`${TASKS_BASE}/dashboard/upcoming${buildQuery({ days, ...params })}`, { signal });
    return Array.isArray(res) ? res : extractArray(res);
  },

  async getCalendar(params = {}, signal) {
    return request(`${TASKS_BASE}/calendar${buildQuery(params)}`, { signal });
  },

  async getNotifications(limit = 20) {
    const res = await request(`${TASKS_BASE}/notifications${buildQuery({ limit })}`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async markNotificationRead(id) {
    return request(`${TASKS_BASE}/notifications/${id}/read`, { method: 'POST' });
  },

  async markAllNotificationsRead() {
    return request(`${TASKS_BASE}/notifications/read-all`, { method: 'POST' });
  },

  async getSavedViews() {
    const res = await request(`${TASKS_BASE}/views`);
    return Array.isArray(res) ? res : extractArray(res);
  },

  async saveView(payload) {
    return request(`${TASKS_BASE}/views`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteView(viewId) {
    return request(`${TASKS_BASE}/views/${viewId}`, { method: 'DELETE' });
  },

  async getReports(params = {}) {
    return request(`${TASKS_BASE}/reports${buildQuery(params)}`);
  },

  async downloadReportsCsv(params = {}) {
    const res = await fetch(`${TASKS_BASE}/reports/export${buildQuery(params)}`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Export failed (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hrms-tasks-report.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  // Reference helpers (Branches, Departments)
  async getBranches() {
    const res = await fetch(API_ENDPOINTS.GET_ACTIVE_BRANCHES, { headers: getAuthHeaders() });
    const data = await safeReadJson(res);
    return res.ok ? extractArray(data) : [];
  },

  async getDepartments() {
    const res = await fetch(API_ENDPOINTS.GET_ACTIVE_DEPARTMENTS, { headers: getAuthHeaders() });
    const data = await safeReadJson(res);
    return res.ok ? extractArray(data) : [];
  },

  // Lifecycle Reopen, Cancel & Dependencies
  async reopen(taskId, reason) {
    const data = await request(`${TASKS_BASE}/${taskId}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'Task reopened', comment: reason || 'Task reopened' }),
    });
    notifyTaskDataChanged();
    return data;
  },

  async cancel(taskId, reason) {
    const data = await request(`${TASKS_BASE}/${taskId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'Task cancelled', comment: reason || 'Task cancelled' }),
    });
    notifyTaskDataChanged();
    return data;
  },

  async getDependencies(taskId) {
    const data = await request(`${TASKS_BASE}/${taskId}/dependencies`);
    return Array.isArray(data) ? data : [];
  },

  async addDependency(taskId, dependsOnTaskId) {
    const data = await request(`${TASKS_BASE}/${taskId}/dependencies`, {
      method: 'POST',
      body: JSON.stringify({ dependsOnTaskId: Number(dependsOnTaskId) }),
    });
    notifyTaskDataChanged();
    return data;
  },

  async removeDependency(taskId, dependsOnTaskId) {
    const data = await request(`${TASKS_BASE}/${taskId}/dependencies/${dependsOnTaskId}`, {
      method: 'DELETE',
    });
    notifyTaskDataChanged();
    return data;
  },

  async getScheduleWarnings(taskId) {
    const data = await request(`${TASKS_BASE}/${taskId}/schedule-warnings`);
    return Array.isArray(data) ? data : [];
  },

  // Leave Overlap Check & Deadline Extension APIs
  async checkLeaveOverlap(employeeId, startDate, endDate, signal) {
    return request(
      `${API_ENDPOINTS.CHECK_LEAVE_OVERLAP}${buildQuery({ employeeId, startDate, endDate })}`,
      { signal }
    );
  },

  async getPendingDeadlineExtensions(signal) {
    const res = await request(API_ENDPOINTS.GET_PENDING_DEADLINE_EXTENSIONS, { signal });
    return Array.isArray(res) ? res : [];
  },

  async getTaskDeadlineExtensions(taskId, signal) {
    const res = await request(API_ENDPOINTS.GET_TASK_DEADLINE_EXTENSIONS(taskId), { signal });
    return Array.isArray(res) ? res : [];
  },

  async applyDeadlineExtension(extId, reason, revisedDueDate) {
    const payload = { reason };
    if (revisedDueDate) payload.revisedDueDate = revisedDueDate;
    const data = await request(API_ENDPOINTS.APPLY_DEADLINE_EXTENSION(extId), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return data;
  },

  async dismissDeadlineExtension(extId, reason) {
    const data = await request(API_ENDPOINTS.DISMISS_DEADLINE_EXTENSION(extId), {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    notifyTaskDataChanged();
    return data;
  },

  async getLeaveExtensionPolicy(signal) {
    return request(API_ENDPOINTS.GET_LEAVE_EXTENSION_POLICY, { signal });
  },

  async updateLeaveExtensionPolicy(autoExtensionEnabled) {
    return request(API_ENDPOINTS.UPDATE_LEAVE_EXTENSION_POLICY, {
      method: 'PUT',
      body: JSON.stringify({ autoExtensionEnabled: Boolean(autoExtensionEnabled) }),
    });
  },

  async uploadDailyReportProof(reportId, file) {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(API_ENDPOINTS.UPLOAD_DAILY_REPORT_PROOF(reportId), {
      method: 'POST',
      headers: getMultipartAuthHeaders(),
      body: formData,
    });
    const data = await safeReadJson(res);
    if (!res.ok || (typeof data?.status === 'number' && data.status >= 400)) {
      throw new Error(parseApiError(res, data, 'Failed to attach proof'));
    }
    notifyTaskDataChanged();
    return unwrapResponse(data);
  },

  // Task-Integrated Progress & Performance APIs
  async getTaskProgressSummary(params = {}, signal) {
    return request(`${API_ENDPOINTS.GET_PROGRESS_SUMMARY}${buildQuery(params)}`, { signal });
  },

  async getTaskProgressPaged(params = {}, signal) {
    return request(`${API_ENDPOINTS.GET_PROGRESS_TASKS}${buildQuery(params)}`, { signal });
  },

  async getPerformanceDashboard(params = {}, signal) {
    return request(`${API_ENDPOINTS.GET_PERFORMANCE_DASHBOARD}${buildQuery(params)}`, { signal });
  },

  async getEmployeePerformancePaged(params = {}, signal) {
    return request(`${API_ENDPOINTS.GET_PERFORMANCE_EMPLOYEES_PAGED}${buildQuery(params)}`, { signal });
  },

  async getManagerPerformancePaged(params = {}, signal) {
    return request(`${API_ENDPOINTS.GET_PERFORMANCE_MANAGERS_PAGED}${buildQuery(params)}`, { signal });
  },

  async getDepartmentPerformance(params = {}, signal) {
    const data = await request(`${API_ENDPOINTS.GET_PERFORMANCE_DEPARTMENTS}${buildQuery(params)}`, { signal });
    return Array.isArray(data) ? data : [];
  },

  async exportPerformanceCsv(params = {}) {
    const res = await fetch(`${API_ENDPOINTS.EXPORT_PERFORMANCE_CSV}${buildQuery(params)}`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Export failed (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hrms-performance-report.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  async getPerformanceSummary(params = {}, signal) {
    const data = await request(`${API_ENDPOINTS.GET_PERFORMANCE_SUMMARY}${buildQuery(params)}`, { signal });
    return Array.isArray(data) ? data : [];
  },

  async getMyPerformance(params = {}, signal) {
    return request(`${API_ENDPOINTS.GET_MY_PERFORMANCE}${buildQuery(params)}`, { signal });
  },

  async getEmployeePerformance(employeeId, params = {}, signal) {
    return request(`${API_ENDPOINTS.GET_EMPLOYEE_PERFORMANCE(employeeId)}${buildQuery(params)}`, { signal });
  },

  async getPerformancePolicy() {
    return request(API_ENDPOINTS.GET_PERFORMANCE_POLICY);
  },

  async updatePerformancePolicy(payload, activateOfficial = false) {
    const data = await request(`${API_ENDPOINTS.UPDATE_PERFORMANCE_POLICY}?activateOfficial=${Boolean(activateOfficial)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return data;
  },

  async createPerformanceReview(payload) {
    const data = await request(API_ENDPOINTS.CREATE_REVIEW, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyTaskDataChanged();
    return data;
  },

  async finalizePerformanceReview(reviewId) {
    const data = await request(API_ENDPOINTS.FINALIZE_REVIEW(reviewId), {
      method: 'POST',
    });
    notifyTaskDataChanged();
    return data;
  },
};
