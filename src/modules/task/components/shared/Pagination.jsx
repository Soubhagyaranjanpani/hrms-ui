import React from 'react';
import { FaChevronLeft, FaChevronRight } from 'react-icons/fa';

export default function Pagination({
  page = 0,
  size = 10,
  totalElements = 0,
  totalPages = 0,
  onPageChange,
  onSizeChange,
  pageSizes = [10, 20, 50],
  label = 'records',
}) {
  const safeTotalPages = Math.max(1, totalPages || Math.ceil(totalElements / Math.max(1, size)) || 1);
  const startItem = totalElements === 0 ? 0 : page * size + 1;
  const endItem = Math.min((page + 1) * size, totalElements);

  return (
    <div className="cu-pagination">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span>
          Showing <strong>{startItem}</strong>–<strong>{endItem}</strong> of <strong>{totalElements}</strong> {label}
        </span>
        {typeof onSizeChange === 'function' && (
          <select
            className="cu-select"
            style={{ width: 'auto', minWidth: 92 }}
            aria-label="Rows per page"
            value={size}
            onChange={(e) => onSizeChange(Number(e.target.value))}
          >
            {pageSizes.map((s) => (
              <option key={s} value={s}>{s} / page</option>
            ))}
          </select>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          className="cu-btn cu-btn-outline cu-btn-sm"
          disabled={page <= 0}
          onClick={() => onPageChange(Math.max(0, page - 1))}
        >
          <FaChevronLeft size={10} /> Previous
        </button>
        <span style={{ fontSize: 12, padding: '0 6px', color: '#475569' }}>
          Page <strong>{totalElements === 0 ? 0 : page + 1}</strong> of <strong>{totalElements === 0 ? 0 : safeTotalPages}</strong>
        </span>
        <button
          type="button"
          className="cu-btn cu-btn-outline cu-btn-sm"
          disabled={page + 1 >= safeTotalPages || totalElements === 0}
          onClick={() => onPageChange(page + 1)}
        >
          Next <FaChevronRight size={10} />
        </button>
      </div>
    </div>
  );
}
