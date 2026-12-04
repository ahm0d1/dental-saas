import React from 'react';
import { DateRange } from '@/types';
import { useLocale } from '@/hooks';
import { SelectMenu } from '@/components/form/SelectMenu';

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
      <SelectMenu
        value={value}
        onChange={(next) => onChange(next as DateRange)}
        disabled={disabled}
        className="h-8 w-auto text-xs font-medium"
        options={DATE_RANGE_OPTIONS.map((opt) => ({
          value: opt.value,
          label: t(`dateRange.${opt.key}`, opt.label),
        }))}
      />
    </div>
  );
};
