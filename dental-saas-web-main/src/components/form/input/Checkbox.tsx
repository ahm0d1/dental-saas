import type React from "react";

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** With a label the box and text are wrapped in their own <label>. Without one, only the box
   *  is rendered, so it can sit inside a label the caller already has. */
  label?: React.ReactNode;
  /** Extra classes for the box wrapper (e.g. "mt-0.5" to line up with multi-line text). */
  className?: string;
  id?: string;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  "aria-label"?: string;
}

const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  className = "",
  id,
  name,
  disabled = false,
  required,
  "aria-label": ariaLabel,
}) => {
  const box = (
    <span className={`relative inline-flex size-5 shrink-0 ${className}`}>
      <input
        id={id}
        name={name}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
        className="peer size-5 cursor-pointer appearance-none rounded-md border border-gray-300 bg-white transition-colors checked:border-brand-500 checked:bg-brand-500 focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:checked:border-brand-500 dark:checked:bg-brand-500"
      />
      <svg
        className="pointer-events-none absolute inset-0 m-auto hidden size-3.5 text-white peer-checked:block"
        viewBox="0 0 14 14"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M11.6666 3.5L5.24992 9.91667L2.33325 7"
          stroke="currentColor"
          strokeWidth="1.94437"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );

  if (!label) return box;

  return (
    <label
      className={`inline-flex items-center gap-3 ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
    >
      {box}
      <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{label}</span>
    </label>
  );
};

export default Checkbox;
