import React from 'react';
import '../../styles/commonEnterprise.css';

const PAGE_SIZES = [10, 20, 50, 100];

export default function Pagination({
  page = 1,
  pageSize = 10,
  totalItems = 0,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = PAGE_SIZES,
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);

  const pageNumbers = [];
  const winStart = Math.max(1, safePage - 1);
  const winEnd = Math.min(totalPages, safePage + 1);
  if (winStart > 1) {
    pageNumbers.push(1);
    if (winStart > 2) pageNumbers.push('...');
  }
  for (let p = winStart; p <= winEnd; p++) pageNumbers.push(p);
  if (winEnd < totalPages) {
    if (winEnd < totalPages - 1) pageNumbers.push('...');
    pageNumbers.push(totalPages);
  }

  return (
    <div className="ent-pagination" role="navigation" aria-label="Pagination">
      <div className="ent-pg-info">
        Showing <strong>{start}–{end}</strong> of <strong>{totalItems}</strong> records
      </div>

      <div className="ent-pg-controls">
        {onPageSizeChange && (
          <select
            className="ent-pg-size"
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            {pageSizeOptions.map((sz) => (
              <option key={sz} value={sz}>{sz} / page</option>
            ))}
          </select>
        )}

        <button
          type="button"
          className="ent-pg-btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange && onPageChange(1)}
          aria-label="First page"
        >
          «
        </button>
        <button
          type="button"
          className="ent-pg-btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange && onPageChange(safePage - 1)}
          aria-label="Previous page"
        >
          Prev
        </button>

        {pageNumbers.map((item, idx) =>
          item === '...' ? (
            <span key={`e-${idx}`} style={{ padding: '0 4px' }}>…</span>
          ) : (
            <button
              key={item}
              type="button"
              className={`ent-pg-btn${item === safePage ? ' is-active' : ''}`}
              aria-current={item === safePage ? 'page' : undefined}
              onClick={() => onPageChange && onPageChange(item)}
            >
              {item}
            </button>
          )
        )}

        <button
          type="button"
          className="ent-pg-btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange && onPageChange(safePage + 1)}
          aria-label="Next page"
        >
          Next
        </button>
        <button
          type="button"
          className="ent-pg-btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange && onPageChange(totalPages)}
          aria-label="Last page"
        >
          »
        </button>
      </div>
    </div>
  );
}
