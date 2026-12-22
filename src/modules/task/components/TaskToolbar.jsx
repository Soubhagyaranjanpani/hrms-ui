import React, { useState, useRef, useEffect } from 'react';
import {
  FaPlus, FaLayerGroup, FaUserCheck, FaSearch, FaFilter,
  FaSort, FaColumns, FaList, FaColumns as FaBoard, FaCalendarAlt,
  FaBookmark, FaRedo
} from 'react-icons/fa';
import { OPTIONAL_COLUMNS } from '../utils/taskUiHelpers';

export default function TaskToolbar({
  canManageTasks,
  searchInput,
  onSearchChange,
  showFilters,
  onToggleFilters,
  activeFilterCount,
  groupBy,
  onGroupByChange,
  sortBy,
  onSortByChange,
  visibleColumns,
  onToggleColumn,
  viewMode,
  onViewModeChange,
  onAddTaskClick,
  onBulkCreateClick,
  onAssignTasksClick,
  savedViews = [],
  onApplyView,
  onSaveCurrentView,
  onResetFilters,
}) {
  const [openMenu, setOpenMenu] = useState(null); // 'group' | 'sort' | 'columns' | 'views' | null
  const [newViewName, setNewViewName] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const toggleMenu = (key) => setOpenMenu((prev) => (prev === key ? null : key));

  return (
    <div className="cu-toolbar" ref={wrapRef}>
      <div className="cu-toolbar-left">
        {canManageTasks && (
          <>
            <button
              type="button"
              className="cu-btn cu-btn-primary"
              onClick={onAddTaskClick}
            >
              <FaPlus size={11} /> Add Task
            </button>
            <button
              type="button"
              className="cu-btn cu-btn-outline"
              onClick={onBulkCreateClick}
            >
              <FaLayerGroup size={11} /> Bulk Create
            </button>
            <button
              type="button"
              className="cu-btn cu-btn-outline"
              onClick={onAssignTasksClick}
            >
              <FaUserCheck size={11} /> Assign Tasks
            </button>
          </>
        )}
      </div>

      <div className="cu-toolbar-right">
        <div className="cu-search-box">
          <FaSearch size={12} />
          <input
            type="text"
            className="cu-input"
            placeholder="Search title, TSK-code, assignee…"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search tasks"
          />
        </div>

        <button
          type="button"
          className={`cu-btn ${showFilters || activeFilterCount > 0 ? 'cu-btn-primary' : 'cu-btn-outline'}`}
          onClick={onToggleFilters}
        >
          <FaFilter size={11} />
          <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>

        {/* Group By */}
        <div className="cu-popover-wrap">
          <button
            type="button"
            className="cu-btn cu-btn-outline"
            onClick={() => toggleMenu('group')}
          >
            <FaLayerGroup size={11} />
            <span>Group: {groupBy === 'none' ? 'None' : groupBy}</span>
          </button>
          {openMenu === 'group' && (
            <div className="cu-popover" style={{ minWidth: 180 }}>
              {[
                { key: 'none', label: 'None' },
                { key: 'status', label: 'Status' },
                { key: 'priority', label: 'Priority' },
                { key: 'assignee', label: 'Assignee' },
                { key: 'department', label: 'Department' },
                { key: 'dueDate', label: 'Due Date' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className="cu-btn cu-btn-ghost"
                  style={{
                    width: '100%',
                    justifyContent: 'space-between',
                    fontWeight: groupBy === opt.key ? 600 : 400,
                    color: groupBy === opt.key ? '#DC2626' : '#111827',
                  }}
                  onClick={() => {
                    onGroupByChange(opt.key);
                    setOpenMenu(null);
                  }}
                >
                  <span>{opt.label}</span>
                  {groupBy === opt.key && <span>✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Sort */}
        <div className="cu-popover-wrap">
          <button
            type="button"
            className="cu-btn cu-btn-outline"
            onClick={() => toggleMenu('sort')}
          >
            <FaSort size={11} /> Sort
          </button>
          {openMenu === 'sort' && (
            <div className="cu-popover" style={{ minWidth: 200 }}>
              {[
                { value: 'createdAt,desc', label: 'Newest First' },
                { value: 'dueDate,asc', label: 'Due Date (Earliest)' },
                { value: 'dueDate,desc', label: 'Due Date (Latest)' },
                { value: 'priority,desc', label: 'Priority' },
                { value: 'status,asc', label: 'Status' },
                { value: 'progress,desc', label: 'Progress (High → Low)' },
                { value: 'title,asc', label: 'Title (A → Z)' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="cu-btn cu-btn-ghost"
                  style={{
                    width: '100%',
                    justifyContent: 'space-between',
                    fontWeight: sortBy === opt.value ? 600 : 400,
                    color: sortBy === opt.value ? '#DC2626' : '#111827',
                  }}
                  onClick={() => {
                    onSortByChange(opt.value);
                    setOpenMenu(null);
                  }}
                >
                  <span>{opt.label}</span>
                  {sortBy === opt.value && <span>✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Optional Columns */}
        <div className="cu-popover-wrap">
          <button
            type="button"
            className="cu-btn cu-btn-outline"
            onClick={() => toggleMenu('columns')}
          >
            <FaColumns size={11} /> Columns
          </button>
          {openMenu === 'columns' && (
            <div className="cu-popover" style={{ minWidth: 210 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748B', padding: '4px 8px' }}>
                OPTIONAL COLUMNS
              </div>
              {OPTIONAL_COLUMNS.map((col) => (
                <label
                  key={col.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 8px',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(visibleColumns[col.key])}
                    onChange={() => onToggleColumn(col.key)}
                  />
                  <span>{col.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Saved Views */}
        <div className="cu-popover-wrap">
          <button
            type="button"
            className="cu-btn cu-btn-outline"
            onClick={() => toggleMenu('views')}
            title="Saved Views"
          >
            <FaBookmark size={11} /> Views
          </button>
          {openMenu === 'views' && (
            <div className="cu-popover" style={{ minWidth: 240 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748B', padding: '4px 6px' }}>
                SAVED VIEWS
              </div>
              {savedViews.length === 0 ? (
                <div style={{ fontSize: 12, color: '#64748B', padding: '6px' }}>No saved views yet</div>
              ) : (
                savedViews.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="cu-btn cu-btn-ghost"
                    style={{ width: '100%', justifyContent: 'space-between' }}
                    onClick={() => {
                      onApplyView?.(v);
                      setOpenMenu(null);
                    }}
                  >
                    <span>{v.name}</span>
                    <span style={{ fontSize: 11, color: '#64748B' }}>{v.viewType}</span>
                  </button>
                ))
              )}
              <div style={{ borderTop: '1px solid #E5E7EB', marginTop: 6, paddingTop: 6, display: 'flex', gap: 4 }}>
                <input
                  type="text"
                  className="cu-input"
                  style={{ flex: 1, height: 28, fontSize: 12 }}
                  placeholder="Save view name…"
                  value={newViewName}
                  onChange={(e) => setNewViewName(e.target.value)}
                />
                <button
                  type="button"
                  className="cu-btn cu-btn-primary cu-btn-sm"
                  disabled={!newViewName.trim()}
                  onClick={() => {
                    onSaveCurrentView?.(newViewName.trim());
                    setNewViewName('');
                    setOpenMenu(null);
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          )}
        </div>

        {activeFilterCount > 0 && (
          <button
            type="button"
            className="cu-btn cu-btn-ghost"
            onClick={onResetFilters}
            title="Reset all filters"
          >
            <FaRedo size={11} /> Reset
          </button>
        )}

        {/* List / Board / Calendar Switcher */}
        <div className="cu-view-switcher" role="group" aria-label="Task view mode">
          <button
            type="button"
            className={`cu-view-btn ${viewMode === 'list' ? 'active' : ''}`}
            onClick={() => onViewModeChange('list')}
          >
            <FaList size={11} /> List
          </button>
          <button
            type="button"
            className={`cu-view-btn ${viewMode === 'board' ? 'active' : ''}`}
            onClick={() => onViewModeChange('board')}
          >
            <FaBoard size={11} /> Board
          </button>
          <button
            type="button"
            className={`cu-view-btn ${viewMode === 'calendar' ? 'active' : ''}`}
            onClick={() => onViewModeChange('calendar')}
          >
            <FaCalendarAlt size={11} /> Calendar
          </button>
        </div>
      </div>
    </div>
  );
}
