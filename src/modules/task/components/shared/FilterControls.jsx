import React from 'react';
import { FaSearch, FaTimes } from 'react-icons/fa';
import { STATUS_OPTIONS, PRIORITY_OPTIONS } from '../../utils/taskUiHelpers';
import { cleanPersonName } from '../../../../Task/taskAccess';

export function SearchInput({ value, onChange, placeholder = 'Search…', style = {} }) {
  return (
    <div className="cu-search-box" style={style}>
      <FaSearch size={12} />
      <input
        type="text"
        className="cu-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </div>
  );
}

export function BranchFilter({ branches = [], value, onChange }) {
  return (
    <select
      className="cu-select"
      style={{ width: 'auto', minWidth: 135 }}
      aria-label="Filter by branch"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="ALL">All Branches</option>
      {branches.map((b) => (
        <option key={b.id} value={String(b.id)}>{b.name}</option>
      ))}
    </select>
  );
}

export function DepartmentFilter({ departments = [], value, onChange }) {
  return (
    <select
      className="cu-select"
      style={{ width: 'auto', minWidth: 145 }}
      aria-label="Filter by department"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="ALL">All Departments</option>
      {departments.map((d) => (
        <option key={d.id} value={String(d.id)}>{d.name}</option>
      ))}
    </select>
  );
}

export function ManagerFilter({ managers = [], value, onChange }) {
  return (
    <select
      className="cu-select"
      style={{ width: 'auto', minWidth: 145 }}
      aria-label="Filter by manager"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="ALL">All Managers</option>
      {managers.map((m) => (
        <option key={m.id} value={String(m.id)}>
          {cleanPersonName(m.name || m.fullName) || `Manager #${m.id}`}
        </option>
      ))}
    </select>
  );
}

export function EmployeeFilter({ employees = [], value, onChange, label = 'All Employees' }) {
  return (
    <select
      className="cu-select"
      style={{ width: 'auto', minWidth: 150 }}
      aria-label="Filter by employee"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="ALL">{label}</option>
      {employees.map((e) => (
        <option key={e.id} value={String(e.id)}>
          {cleanPersonName(e.name || e.fullName) || `Emp #${e.id}`}
        </option>
      ))}
    </select>
  );
}

export function StatusFilter({ value, onChange, options = STATUS_OPTIONS, allLabel = 'All Statuses' }) {
  return (
    <select
      className="cu-select"
      style={{ width: 'auto', minWidth: 135 }}
      aria-label="Filter by status"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="ALL">{allLabel}</option>
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  );
}

export function PriorityFilter({ value, onChange }) {
  return (
    <select
      className="cu-select"
      style={{ width: 'auto', minWidth: 120 }}
      aria-label="Filter by priority"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="ALL">All Priorities</option>
      {PRIORITY_OPTIONS.map((opt) => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  );
}

export function DateRangeFilter({ from, to, onFromChange, onToChange, fromLabel = 'From', toLabel = 'To' }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <input
        type="date"
        className="cu-input"
        style={{ width: 'auto', minWidth: 130 }}
        aria-label={fromLabel}
        title={fromLabel}
        value={from}
        onChange={(e) => onFromChange(e.target.value)}
      />
      <span style={{ fontSize: 12, color: '#64748B' }}>–</span>
      <input
        type="date"
        className="cu-input"
        style={{ width: 'auto', minWidth: 130 }}
        aria-label={toLabel}
        title={toLabel}
        value={to}
        onChange={(e) => onToChange(e.target.value)}
      />
    </div>
  );
}

export function ClearFiltersButton({ visible, onClick }) {
  if (!visible) return null;
  return (
    <button type="button" className="cu-btn cu-btn-ghost cu-btn-sm" onClick={onClick}>
      <FaTimes size={10} /> Clear Filters
    </button>
  );
}
