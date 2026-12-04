"use client";

import React from "react";
import Link from "next/link";
import Avatar from "@/components/ui/avatar/Avatar";
import AvatarText from "@/components/ui/avatar/AvatarText";

type PersonCellProps = {
  name: string;
  subtitle?: string;
  imageUrl?: string | null;
  onClick?: () => void;
  href?: string;
};

export function PersonCell({ name, subtitle, imageUrl, onClick, href }: PersonCellProps) {
  const avatar = imageUrl ? (
    <Avatar src={imageUrl} alt={name} size="small" />
  ) : (
    <AvatarText name={name} className="h-9 w-9 text-xs" />
  );

  const content = (
    <>
      {avatar}
      <div className="min-w-0 text-start">
        <div className="truncate text-sm font-medium text-gray-800 dark:text-white/90">{name}</div>
        {subtitle ? (
          <div className="truncate text-xs text-gray-500 dark:text-gray-400">
            <span dir="ltr">{subtitle}</span>
          </div>
        ) : null}
      </div>
    </>
  );

  const rowClass = "flex items-center gap-3 min-w-[160px]";

  if (href) {
    return (
      <Link href={href} className={`${rowClass} group hover:opacity-90`}>
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${rowClass} group text-start`}>
        {content}
      </button>
    );
  }

  return <div className={rowClass}>{content}</div>;
}
