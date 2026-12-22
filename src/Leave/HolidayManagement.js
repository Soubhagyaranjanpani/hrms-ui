








// src/pages/holiday/HolidayManagement.jsx
import React, { useState, useEffect, useCallback } from 'react';
import {
    FaPlus,
    FaSearch,
    FaTimes,
    FaTrashAlt,
    FaCalendarAlt,
    FaUpload,
    FaFileAlt,
    FaChevronLeft,
    FaChevronRight,
    FaGift,
    FaCloudUploadAlt,
    FaArrowLeft,
    FaSave,
    FaExclamationCircle,
    FaEdit,
    FaList,
    FaCalendarWeek
} from 'react-icons/fa';
import { toast } from '../components/Toast';
import LoadingSpinner from '../components/LoadingSpinner';
import { API_ENDPOINTS, STORAGE_KEYS } from '../config/api.config';

/* ─── Validation Rules ─── */
const RULES = {
    name: {
        required: true,
        minLen: 2,
        maxLen: 100,
        pattern: /^[a-zA-Z0-9\s\-',.!&()]+$/,
        patternMsg: 'Only letters, numbers, spaces and basic punctuation allowed'
    },
    date: {
        required: true,
        validate: (value) => {
            if (!value) return '';
            const selectedDate = new Date(value);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            if (selectedDate < today) return 'Holiday date cannot be in the past';
            return '';
        }
    },
    description: {
        required: false,
        maxLen: 500
    }
};

const validate = (field, value) => {
    const r = RULES[field];
    if (!r) return '';
    const v = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
    if (r.required && !v) return 'This field is required';
    if (!v && !r.required) return '';
    if (r.minLen && v.length < r.minLen) return `Minimum ${r.minLen} characters required`;
    if (r.maxLen && v.length > r.maxLen) return `Maximum ${r.maxLen} characters allowed`;
    if (r.pattern && !r.pattern.test(v)) return r.patternMsg;
    if (r.validate) {
        const customError = r.validate(value);
        if (customError) return customError;
    }
    return '';
};

const FieldError = ({ msg }) =>
    msg ? (
        <span className="field-err">
            <FaExclamationCircle size={10} /> {msg}
        </span>
    ) : null;

const CharCount = ({ value, max }) => {
    const len = (value || '').length;
    const warn = len > max * 0.85;
    return (
        <span className="char-count" style={{ color: warn ? '#f97316' : '#8b92b8' }}>
            {len}/{max}
        </span>
    );
};

const HolidayManagement = () => {
    const [view, setView] = useState('list');
    const [displayMode, setDisplayMode] = useState('calendar'); // 'calendar' or 'table'
    const [editMode, setEditMode] = useState(false);
    const [selectedHoliday, setSelectedHoliday] = useState(null);

    const [holidays, setHolidays] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [uploading, setUploading] = useState(false);

    const [searchTerm, setSearchTerm] = useState('');
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [holidayToDelete, setHolidayToDelete] = useState(null);
    const [currentMonth, setCurrentMonth] = useState(new Date());

    const [formData, setFormData] = useState({
        name: '',
        date: '',
        description: ''
    });
    const [errors, setErrors] = useState({});
    const [touched, setTouched] = useState({});

    const [uploadFile, setUploadFile] = useState(null);

    const getAuthToken = () => localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);

    const fetchHolidays = useCallback(async () => {
        setLoading(true);
        try {
            const response = await fetch(API_ENDPOINTS.GET_ALL_HOLIDAYS, {
                headers: {
                    'Authorization': `Bearer ${getAuthToken()}`,
                    'Content-Type': 'application/json'
                }
            });
            const result = await response.json();
            if (result.status === 200 && result.response) setHolidays(result.response);
            else setHolidays([]);
        } catch (error) {
            console.error('Fetch holidays error:', error);
            toast.error('Error', 'Failed to fetch holidays');
            setHolidays([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (view === 'list') fetchHolidays();
    }, [fetchHolidays, view]);

    const handleChange = (field, value) => {
        const updated = { ...formData, [field]: value };
        setFormData(updated);
        if (touched[field]) setErrors(prev => ({ ...prev, [field]: validate(field, value) }));
    };

    const handleBlur = (field) => {
        setTouched(prev => ({ ...prev, [field]: true }));
        setErrors(prev => ({ ...prev, [field]: validate(field, formData[field]) }));
    };

    const validateAll = () => {
        const errs = {};
        ['name', 'date', 'description'].forEach(f => {
            const err = validate(f, formData[f]);
            if (err) errs[f] = err;
        });
        return errs;
    };

    const handleCreate = async (e) => {
        e.preventDefault();
        const allFields = ['name', 'date', 'description'];
        setTouched(allFields.reduce((a, f) => ({ ...a, [f]: true }), {}));
        const errs = validateAll();
        setErrors(errs);
        if (Object.keys(errs).length > 0) {
            toast.warning('Validation Error', 'Please fix the highlighted fields');
            return;
        }
        setSubmitting(true);
        try {
            const response = await fetch(API_ENDPOINTS.CREATE_HOLIDAY, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${getAuthToken()}` },
                body: JSON.stringify(formData)
            });
            const result = await response.json();
            if (result.status === 200) {
                toast.success('Success', 'Holiday created successfully');
                resetForm();
                setView('list');
                fetchHolidays();
            } else {
                toast.error('Error', result.message || 'Failed to create holiday');
            }
        } catch (error) {
            toast.error('Error', 'Network error while creating holiday');
        } finally {
            setSubmitting(false);
        }
    };

    // The supplied backend has no holiday update endpoint.
    const handleEdit = () => toast.warning('Unavailable', 'Holiday editing is not supported by the existing API');
    const handleUpdate = (e) => { e.preventDefault(); handleEdit(); };

    const confirmDelete = (holiday) => {
        setHolidayToDelete(holiday);
        setShowDeleteModal(true);
    };

    const handleDelete = async () => {
        if (!holidayToDelete) return;
        try {
            const response = await fetch(API_ENDPOINTS.DELETE_HOLIDAY(holidayToDelete.id), {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${getAuthToken()}` }
            });
            const result = await response.json();
            if (result.status === 200) {
                toast.success('Success', `${holidayToDelete.name} deleted successfully`);
                setShowDeleteModal(false);
                setHolidayToDelete(null);
                fetchHolidays();
            } else {
                toast.error('Error', result.message || 'Failed to delete holiday');
            }
        } catch (error) {
            toast.error('Error', 'Network error while deleting holiday');
        }
    };

    const handleUpload = async (e) => {
        e.preventDefault();
        if (!uploadFile) {
            toast.warning('Warning', 'Please select a CSV file to upload');
            return;
        }
        if (!uploadFile.name.endsWith('.csv')) {
            toast.error('Error', 'Please upload a valid CSV file');
            return;
        }
        setUploading(true);
        const formDataUpload = new FormData();
        formDataUpload.append('file', uploadFile);
        try {
            const token = localStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
            const response = await fetch(API_ENDPOINTS.UPLOAD_HOLIDAYS, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formDataUpload
            });
            const result = await response.json();
            if (result.status === 200) {
                toast.success('Success', result.message || 'Holidays uploaded successfully');
                setUploadFile(null);
                setView('list');
                fetchHolidays();
            } else {
                toast.error('Error', result.message || 'Failed to upload holidays');
            }
        } catch (error) {
            toast.error('Error', 'Network error while uploading file');
        } finally {
            setUploading(false);
        }
    };

    const resetForm = () => {
        setFormData({ name: '', date: '', description: '' });
        setErrors({});
        setTouched({});
        setEditMode(false);
        setSelectedHoliday(null);
        setUploadFile(null);
    };

    const formatDate = (dateStr) => {
        if (!dateStr) return 'N/A';
        const date = new Date(dateStr);
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    };

    const getHolidayStatus = (dateStr) => {
        const holidayDate = new Date(dateStr);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (holidayDate.getTime() === today.getTime()) return { label: 'Today', variant: 'warning' };
        else if (holidayDate > today) return { label: 'Upcoming', variant: 'info' };
        else return { label: 'Passed', variant: 'secondary' };
    };

    const isFieldOk = (f) => touched[f] && !errors[f] && formData[f]?.trim();
    const isFieldErr = (f) => touched[f] && !!errors[f];

    const getStatistics = () => {
        const total = holidays.length;
        const today = new Date().toISOString().split('T')[0];
        const upcoming = holidays.filter(h => new Date(h.date) > new Date()).length;
        const todayCount = holidays.filter(h => h.date === today).length;
        const passed = holidays.filter(h => new Date(h.date) < new Date()).length;
        return { total, upcoming, todayCount, passed };
    };
    const stats = getStatistics();

    const filteredHolidays = holidays.filter(holiday =>
        holiday.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        holiday.date?.includes(searchTerm)
    );

    // Calendar helpers
    const getDaysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
    const getFirstDayOfMonth = (year, month) => new Date(year, month, 1).getDay();
    const getHolidaysForDate = (dateStr) => holidays.filter(h => h.date === dateStr);
    const isFutureDate = (dateStr) => new Date(dateStr) > new Date();
    const getDateStatusClass = (dateStr) => {
        if (dateStr === new Date().toISOString().split('T')[0]) return 'calendar-day-today';
        return getHolidaysForDate(dateStr).length > 0 ? 'calendar-day-holiday' : '';
    };
    const getDateTooltip = (dateStr) => {
        const h = getHolidaysForDate(dateStr);
        return h.length ? `🎉 ${h.map(hh => hh.name).join(', ')}` : '';
    };

    const changeMonth = (inc) => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + inc, 1));
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const renderCalendar = () => {
        const year = currentMonth.getFullYear();
        const month = currentMonth.getMonth();
        const daysInMonth = getDaysInMonth(year, month);
        const firstDay = getFirstDayOfMonth(year, month);
        const days = [];
        for (let i = 0; i < firstDay; i++) days.push(<div key={`empty-${i}`} className="calendar-day empty"></div>);
        for (let day = 1; day <= daysInMonth; day++) {
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const hasHoliday = getHolidaysForDate(dateStr).length > 0;
            const statusClass = getDateStatusClass(dateStr);
            days.push(
                <div key={day} className={`calendar-day ${statusClass} ${hasHoliday ? 'has-holiday' : ''}`} title={getDateTooltip(dateStr)}>
                    <span className="calendar-day-number">{day}</span>
                    {hasHoliday && <FaGift size={10} style={{ marginTop: '4px', color: '#f59e0b' }} />}
                </div>
            );
        }
        return days;
    };

    const upcomingHolidays = holidays.filter(h => new Date(h.date) >= new Date()).sort((a,b) => new Date(a.date) - new Date(b.date)).slice(0,5);

    if (loading && view === 'list' && holidays.length === 0) return <LoadingSpinner message="Loading holidays..." />;

    // ──────────────────────────────────────────────────────────────
    // RENDER
    // ──────────────────────────────────────────────────────────────
    return (
        <div className="emp-root">
            {/* Header */}
            <div className="emp-header" style={{ justifyContent: view !== 'list' ? 'space-between' : 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                {view !== 'list' ? (
                    <>
                        <div>
                            <h1 className="emp-title">{view === 'upload' ? 'Bulk Upload Holidays' : (editMode ? 'Edit Holiday' : 'Add Holiday')}</h1>
                            <p className="emp-subtitle">{view === 'upload' ? 'Upload multiple holidays via CSV file' : (editMode ? 'Update holiday information' : 'Enter new holiday details')}</p>
                        </div>
                        <button className="emp-back-btn" onClick={() => { setView('list'); resetForm(); }}><FaArrowLeft size={12} /> Back to List</button>
                    </>
                ) : (
                    <>
                        <div>
                            <h1 className="emp-title">Holiday Calendar</h1>
                            <p className="emp-subtitle">{filteredHolidays.length} total holidays</p>
                        </div>
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                            {/* Display Mode Toggle */}
                            <div style={{ display: 'flex', gap: '6px', background: 'var(--bg-surface)', padding: '4px', borderRadius: '12px', border: '1px solid var(--border-light)' }}>
                                <button
                                    className={`mode-btn ${displayMode === 'calendar' ? 'active' : ''}`}
                                    onClick={() => setDisplayMode('calendar')}
                                    style={{
                                        padding: '6px 12px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        background: displayMode === 'calendar' ? 'var(--accent-indigo)' : 'transparent',
                                        color: displayMode === 'calendar' ? 'white' : 'var(--text-muted)',
                                        cursor: 'pointer',
                                        transition: 'all 0.2s'
                                    }}
                                ><FaCalendarWeek size={14} /> Calendar</button>
                                <button
                                    className={`mode-btn ${displayMode === 'table' ? 'active' : ''}`}
                                    onClick={() => setDisplayMode('table')}
                                    style={{
                                        padding: '6px 12px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        background: displayMode === 'table' ? 'var(--accent-indigo)' : 'transparent',
                                        color: displayMode === 'table' ? 'white' : 'var(--text-muted)',
                                        cursor: 'pointer',
                                        transition: 'all 0.2s'
                                    }}
                                ><FaList size={14} /> Table</button>
                            </div>
                            <button className="emp-add-btn" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', color: 'var(--text-primary)' }} onClick={() => { resetForm(); setView('upload'); }}>
                                <FaCloudUploadAlt size={13} /> Bulk Upload
                            </button>
                            <button className="emp-add-btn" onClick={() => { resetForm(); setView('form'); setEditMode(false); }}>
                                <FaPlus size={13} /> Add Holiday
                            </button>
                        </div>
                    </>
                )}
            </div>

            {/* ================= LIST VIEW ================= */}
            {view === 'list' && (
                <>
                    {/* Search Bar */}
                    <div className="emp-search-bar">
                        <div className="emp-search-wrap">
                            <FaSearch className="emp-search-icon" size={12} />
                            <input className="emp-search-input" type="text" placeholder="Search by holiday name or date..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                            {searchTerm && <button className="emp-search-clear" onClick={() => setSearchTerm('')}><FaTimes size={11} /></button>}
                        </div>
                    </div>

                    {/* Production-Level KPI Stats Cards */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px', marginBottom: '20px' }}>
                        {[
                            { label: 'TOTAL HOLIDAYS', value: stats.total, sub: 'All holidays in calendar', color: '#4f46e5', softBg: '#eef2ff' },
                            { label: 'UPCOMING', value: stats.upcoming, sub: 'Yet to come', color: '#059669', softBg: '#ecfdf5' },
                            { label: 'TODAY', value: stats.todayCount, sub: 'Current holiday', color: '#d97706', softBg: '#fffbeb' },
                            { label: 'PASSED', value: stats.passed, sub: 'Already passed', color: '#dc2626', softBg: '#fef2f2' },
                        ].map((card) => (
                            <div
                                key={card.label}
                                style={{
                                    background: '#ffffff',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '14px',
                                    padding: '16px 18px',
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    justifyContent: 'space-between',
                                    gap: '12px',
                                    boxShadow: '0 1px 3px rgba(15,23,42,0.04), 0 4px 12px rgba(15,23,42,0.03)',
                                }}
                            >
                                <div>
                                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em' }}>
                                        {card.label}
                                    </div>
                                    <div style={{ fontSize: '28px', fontWeight: 800, color: card.label === 'TOTAL HOLIDAYS' ? '#0f172a' : card.color, lineHeight: 1.15, marginTop: '6px', fontVariantNumeric: 'tabular-nums' }}>
                                        {card.value}
                                    </div>
                                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                                        {card.sub}
                                    </div>
                                </div>
                                <div style={{ width: 38, height: 38, borderRadius: 10, background: card.softBg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: card.color, flexShrink: 0 }}>
                                    <FaCalendarAlt size={16} />
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Calendar View (Side-by-Side Calendar + Upcoming Holidays) */}
                    {displayMode === 'calendar' && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.55fr) minmax(300px, 1fr)', gap: '18px', alignItems: 'start' }}>
                            <div
                                className="attendance-table-card"
                                style={{
                                    overflow: 'hidden',
                                    background: '#ffffff',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '16px',
                                    boxShadow: '0 1px 3px rgba(15,23,42,0.04), 0 6px 20px rgba(15,23,42,0.03)',
                                    padding: 0,
                                }}
                            >
                                <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0 }}>Holiday Calendar</h3>
                                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#9d174d', background: '#fdf2f8', border: '1px solid #fbcfe8', padding: '3px 11px', borderRadius: '999px' }}>
                                            {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                                        </span>
                                    </div>
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#f8fafc', padding: '3px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                        <button type="button" onClick={() => changeMonth(-1)} className="calendar-nav-btn" style={{ border: 'none', background: 'transparent', padding: '5px 10px', fontSize: '12px', fontWeight: 600 }}>
                                            <FaChevronLeft size={10} /> Prev
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setCurrentMonth(new Date())}
                                            className="calendar-nav-btn"
                                            style={{ border: 'none', background: '#fff', color: '#9d174d', fontWeight: 700, padding: '5px 11px', borderRadius: '7px', fontSize: '12px', boxShadow: '0 1px 2px rgba(15,23,42,0.06)' }}
                                        >
                                            Today
                                        </button>
                                        <button type="button" onClick={() => changeMonth(1)} className="calendar-nav-btn" style={{ border: 'none', background: 'transparent', padding: '5px 10px', fontSize: '12px', fontWeight: 600 }}>
                                            Next <FaChevronRight size={10} />
                                        </button>
                                    </div>
                                </div>
                                <div style={{ padding: '10px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 600, color: '#334155', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '999px', padding: '3px 10px' }}>
                                        <span className="legend-color holiday-color" style={{ width: '9px', height: '9px', borderRadius: '999px' }}></span>Holiday
                                    </span>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 600, color: '#334155', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '999px', padding: '3px 10px' }}>
                                        <span className="legend-color today-color" style={{ width: '9px', height: '9px', borderRadius: '999px' }}></span>Today
                                    </span>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 600, color: '#334155', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '999px', padding: '3px 10px' }}>
                                        <span className="legend-color future-color" style={{ width: '9px', height: '9px', borderRadius: '999px' }}></span>Future Date
                                    </span>
                                </div>
                                <div style={{ padding: '16px 20px' }}>
                                    <div className="calendar-grid">
                                        {weekDays.map(day => (
                                            <div key={day} className="calendar-weekday" style={{ fontSize: '11.5px', padding: '6px 4px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                                {day}
                                            </div>
                                        ))}
                                        {renderCalendar()}
                                    </div>
                                </div>
                            </div>

                            {/* Upcoming Holidays Side Card */}
                            <div
                                className="emp-table-card"
                                style={{
                                    borderRadius: '16px',
                                    overflow: 'hidden',
                                    border: '1px solid #e2e8f0',
                                    boxShadow: '0 1px 3px rgba(15,23,42,0.04), 0 6px 20px rgba(15,23,42,0.03)',
                                }}
                            >
                                <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: '#0f172a' }}>Upcoming Holidays</h3>
                                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#059669', background: '#ecfdf5', padding: '2px 9px', borderRadius: '999px' }}>
                                        {upcomingHolidays.length}
                                    </span>
                                </div>
                                <div style={{ padding: '14px 16px' }}>
                                    {upcomingHolidays.length > 0 ? (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                            {upcomingHolidays.map((holiday) => {
                                                const dateObj = new Date(holiday.date);
                                                const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
                                                const daysUntil = Math.ceil((dateObj - new Date()) / (1000 * 60 * 60 * 24));
                                                return (
                                                    <div
                                                        key={holiday.id}
                                                        style={{
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'space-between',
                                                            gap: '10px',
                                                            padding: '12px 14px',
                                                            background: daysUntil === 0 ? '#fffbeb' : '#f8fafc',
                                                            borderRadius: '12px',
                                                            border: daysUntil === 0 ? '1px solid #fcd34d' : '1px solid #e2e8f0',
                                                        }}
                                                    >
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                                                            <div style={{ width: 38, height: 38, borderRadius: 10, background: daysUntil === 0 ? '#f59e0b' : '#eef2ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: daysUntil === 0 ? '#fff' : '#4f46e5', flexShrink: 0 }}>
                                                                <FaGift size={16} />
                                                            </div>
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                                    {holiday.name}
                                                                </div>
                                                                <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
                                                                    {formatDate(holiday.date)} • {dayName}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', flexShrink: 0 }}>
                                                            {daysUntil === 0 ? (
                                                                <span style={{ background: '#f59e0b', color: '#fff', padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                                                                    Today! 🎉
                                                                </span>
                                                            ) : (
                                                                <span style={{ background: '#eef2ff', color: '#4f46e5', padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                                                    {daysUntil} day{daysUntil !== 1 ? 's' : ''} left
                                                                </span>
                                                            )}
                                                            <div className="emp-actions" style={{ gap: '4px' }}>
                                                                <button className="emp-act emp-act--edit" onClick={() => handleEdit(holiday)}><FaEdit size={11} /></button>
                                                                <button className="emp-act emp-act--del" onClick={() => confirmDelete(holiday)}><FaTrashAlt size={11} /></button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div style={{ textAlign: 'center', padding: '24px 12px', color: '#64748b', fontSize: '12.5px' }}>
                                            No upcoming holidays remaining.
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Table View */}
                    {displayMode === 'table' && (
                        <div className="emp-table-card">
                            <div className="emp-table-wrap">
                                <table className="emp-table">
                                    <thead>
                                        <tr><th>#</th><th>Holiday Name</th><th>Date</th><th>Day</th><th>Status</th><th style={{ textAlign: 'center' }}>Actions</th></tr>
                                    </thead>
                                    <tbody>
                                        {filteredHolidays.length > 0 ? filteredHolidays.map((holiday, idx) => {
                                            const status = getHolidayStatus(holiday.date);
                                            const dayName = new Date(holiday.date).toLocaleDateString('en-US', { weekday: 'long' });
                                            return (
                                                <tr key={holiday.id} className="emp-row">
                                                    <td className="emp-sno">{idx + 1}</td>
                                                    <td><div className="emp-info-cell"><div className="emp-avatar" style={{ background: '#ede9fe', color: '#6366f1' }}><FaGift size={14} /></div><div className="emp-name">{holiday.name}</div></div></td>
                                                    <td className="emp-date">{formatDate(holiday.date)}</td>
                                                    <td>{dayName}</td>
                                                    <td><span className={`emp-pill ${status.variant === 'warning' ? 'emp-pill--coral' : status.variant === 'info' ? 'emp-pill--indigo' : 'emp-pill--muted'}`}>{status.label}</span></td>
                                                    <td><div className="emp-actions"><button className="emp-act emp-act--edit" onClick={() => handleEdit(holiday)}><FaEdit size={12} /></button><button className="emp-act emp-act--del" onClick={() => confirmDelete(holiday)}><FaTrashAlt size={12} /></button></div></td>
                                                </tr>
                                            );
                                        }) : (
                                            <tr><td colSpan="6" className="emp-empty"><div className="emp-empty-inner"><span className="emp-empty-icon">📅</span><p>No holidays found</p><small>{searchTerm ? 'Try a different search term' : 'Click "Add Holiday" to create one'}</small></div></td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* ================= FORM VIEW (Add/Edit Holiday) ================= */}
            {view === 'form' && (
                <div className="emp-form-wrap">
                    <form onSubmit={editMode ? handleUpdate : handleCreate} className="emp-form-compact">
                        <div className="emp-form-section-compact">
                            <div className="emp-section-label">Holiday Information</div>
                            <div className="emp-form-grid-3col">
                                {/* Name (span 3) */}
                                <div className={`emp-field-compact ${isFieldErr('name') ? 'has-error' : ''} ${isFieldOk('name') ? 'has-ok' : ''}`} style={{ gridColumn: 'span 3' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><label className="required">Holiday Name</label><CharCount value={formData.name} max={100} /></div>
                                    <input type="text" placeholder="e.g., Diwali, Christmas, New Year" value={formData.name} maxLength={100} onChange={(e) => handleChange('name', e.target.value)} onBlur={() => handleBlur('name')} />
                                    <FieldError msg={errors.name} />
                                    <small className="task-hint-text">2–100 characters</small>
                                </div>

                                {/* Date */}
                                <div className={`emp-field-compact ${isFieldErr('date') ? 'has-error' : ''} ${isFieldOk('date') ? 'has-ok' : ''}`}>
                                    <label className="required">Date</label>
                                    <input type="date" value={formData.date} onChange={(e) => handleChange('date', e.target.value)} onBlur={() => handleBlur('date')} />
                                    <FieldError msg={errors.date} />
                                </div>

                                {/* Description (span 3) */}
                                <div className={`emp-field-compact ${isFieldErr('description') ? 'has-error' : ''}`} style={{ gridColumn: 'span 3' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><label>Description</label><CharCount value={formData.description} max={500} /></div>
                                    <textarea rows={3} placeholder="Optional description or notes about this holiday" value={formData.description} maxLength={500} onChange={(e) => handleChange('description', e.target.value)} onBlur={() => handleBlur('description')} />
                                    <FieldError msg={errors.description} />
                                    <small className="task-hint-text">Brief description of the holiday (optional)</small>
                                </div>
                            </div>
                        </div>

                        <div className="emp-form-actions">
                            <button type="button" className="emp-cancel-btn" onClick={() => { setView('list'); resetForm(); }}>Cancel</button>
                            <button type="submit" className="emp-add-btn" disabled={submitting} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                {submitting ? <><span className="emp-spinner" /> {editMode ? 'Updating…' : 'Creating…'}</> : <><FaSave size={12} /> {editMode ? 'Update Holiday' : 'Create Holiday'}</>}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* ================= UPLOAD VIEW ================= */}
            {view === 'upload' && (
                <div className="emp-form-wrap">
                    <form onSubmit={handleUpload} className="emp-form-compact">
                        <div className="emp-form-section-compact">
                            <div className="emp-section-label">Bulk Upload Holidays</div>
                            <div style={{ background: '#ede9fe', borderRadius: '12px', padding: '16px', marginBottom: '20px', display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                                <FaFileAlt size={20} style={{ color: '#6366f1', flexShrink: 0 }} />
                                <div><strong>CSV File Format</strong><br />Format: <code>name,date</code><br />Example: <code>Diwali,2024-11-12</code><br /><small>Date format: YYYY-MM-DD (e.g., 2024-12-25)</small></div>
                            </div>
                            <div className="emp-field-compact">
                                <label className="required">Select CSV File</label>
                                <input type="file" accept=".csv" onChange={(e) => setUploadFile(e.target.files[0])} style={{ padding: '10px', border: '1.5px solid var(--border-medium)', borderRadius: '10px', width: '100%' }} />
                                {uploadFile && <div style={{ marginTop: '8px', fontSize: '12px', color: '#10b981' }}>✓ {uploadFile.name} ({(uploadFile.size / 1024).toFixed(1)} KB)</div>}
                                <small className="task-hint-text">Upload a CSV file with holiday names and dates</small>
                            </div>
                        </div>
                        <div className="emp-form-actions">
                            <button type="button" className="emp-cancel-btn" onClick={() => { setView('list'); setUploadFile(null); }}>Cancel</button>
                            <button type="submit" className="emp-add-btn" disabled={uploading} style={{ display: 'inline-flex', gap: '6px' }}>
                                {uploading ? <><span className="emp-spinner" /> Uploading…</> : <><FaUpload size={12} /> Upload & Process</>}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Delete Modal */}
            {showDeleteModal && holidayToDelete && (
                <div className="emp-modal-overlay" onClick={() => setShowDeleteModal(false)}>
                    <div className="emp-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="emp-modal-icon"><FaTrashAlt size={24} /></div>
                        <h3 className="emp-modal-title">Delete Holiday</h3>
                        <p className="emp-modal-body">You're about to permanently delete <strong>{holidayToDelete.name}</strong>.</p>
                        <p className="emp-modal-warn">This action cannot be undone.</p>
                        <div className="emp-modal-actions">
                            <button className="emp-modal-cancel" onClick={() => setShowDeleteModal(false)}>Cancel</button>
                            <button className="emp-modal-confirm" onClick={handleDelete}>Delete</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default HolidayManagement;
