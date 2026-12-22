import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Pagination from './Pagination';
import { CardSkeleton, TableSkeleton, EmptyState, ErrorState, StatusBadge } from './SkeletonLoader';

describe('Common enterprise UI components', () => {
  test('Pagination renders range, handles page navigation and page-size changes', () => {
    const onPageChange = jest.fn();
    const onPageSizeChange = jest.fn();

    render(
      <Pagination
        page={2}
        pageSize={10}
        totalItems={45}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    );

    expect(screen.getByText(/11–20/)).toBeInTheDocument();
    expect(screen.getByText(/45/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(3);

    fireEvent.change(screen.getByRole('combobox', { name: 'Rows per page' }), { target: { value: '20' } });
    expect(onPageSizeChange).toHaveBeenCalledWith(20);
  });

  test('Pagination disables navigation cleanly when totalItems is 0', () => {
    render(<Pagination page={1} pageSize={10} totalItems={0} />);
    expect(screen.getByText(/0–0/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  test('Skeleton, EmptyState, ErrorState, and StatusBadge render cleanly', () => {
    const onRetry = jest.fn();
    render(
      <div>
        <CardSkeleton count={2} />
        <TableSkeleton rows={2} columns={3} />
        <EmptyState title="No leaves" description="Nothing pending." />
        <ErrorState title="Load failed" description="Server error." onRetry={onRetry} />
        <StatusBadge status="APPROVED" />
      </div>
    );

    expect(screen.getByText('No leaves')).toBeInTheDocument();
    expect(screen.getByText('Load failed')).toBeInTheDocument();
    expect(screen.getByText('APPROVED')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
