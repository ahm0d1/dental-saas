import React from 'react';
import { DateRange } from '@/types';
import { useLocale } from '@/hooks';

interface DateRangeDropdownProps {
  value: DateRange;
  onChange: (value: DateRange) => void;
  disabled?: boolean;
}

export const DATE_RANGE_OPTIONS: { key: string; label: string; value: DateRange }[] = [
  { key: 'this_month', label: 'This Month', value: 'this_month' },
  { key: 'last_month', label: 'Last Month', value: 'last_month' },
  { key: 'last_3_months', label: 'Last 3 Months', value: 'last_3_months' },
  { key: 'last_6_months', label: 'Last 6 Months', value: 'last_6_months' },
  { key: 'last_12_months', label: 'Last 12 Months', value: 'last_12_months' },
];

export const DateRangeDropdown: React.FC<DateRangeDropdownProps> = ({
  value,
  onChange,
  disabled = false,
}) => {
  const { t } = useLocale();

  return (
    <div className="relative inline-block text-start">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as DateRange)}
        disabled={disabled}
        className="block w-full rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 py-1.5 ps-3 pe-8 text-xs font-medium text-gray-700 dark:text-gray-200 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:bg-gray-50 dark:disabled:bg-gray-900 disabled:text-gray-400 cursor-pointer transition-colors"
      >
        {DATE_RANGE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {t(`dateRange.${opt.key}`, opt.label)}
          </option>
        ))}
      </select>
    </div>
  );
};
