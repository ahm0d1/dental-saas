"use client";

import React from "react";

type TableIconButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "danger";
  href?: string;
};

const variantClasses = {
  default:
    "text-gray-500 hover:text-brand-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:text-blue-light-300 dark:hover:bg-white/[0.05]",
  primary: "text-brand-500 hover:bg-brand-50 dark:hover:bg-brand-500/10",
  danger:
    "text-gray-500 hover:text-error-600 hover:bg-error-50 dark:hover:text-error-400 dark:hover:bg-error-500/10",
};

export function TableIconButton({
  variant = "default",
  className = "",
  children,
  href,
  ...props
}: TableIconButtonProps) {
  const classes = `inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ${variantClasses[variant]} ${className}`;

  if (href) {
    return (
      <a href={href} className={classes} title={props.title} aria-label={props["aria-label"]}>
        {children}
      </a>
    );
  }

  return (
    <button type="button" className={classes} {...props}>
      {children}
    </button>
  );
}
