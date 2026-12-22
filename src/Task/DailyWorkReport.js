import React from 'react';
import DailyReportForm from '../modules/task/components/DailyReportForm';
import { notifyTaskDataChanged } from './taskAccess';

/**
 * Clean simplified Daily Work Report container delegating directly to DailyReportForm.
 */
export default function DailyWorkReport({
  tasks = [],
  submissions = [],
  onSubmitted,
}) {
  return (
    <DailyReportForm
      tasks={tasks}
      submissions={submissions}
      onSubmitted={(rep) => {
        notifyTaskDataChanged();
        onSubmitted?.(rep);
      }}
    />
  );
}
