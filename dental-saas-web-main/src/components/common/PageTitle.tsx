"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useLocale } from "@/context/LocaleContext";
import { BRAND_NAME } from "@/constants/branding";
import { resolvePageTitle } from "@/config/pageTitles";

/** Sets the translated browser tab title ("<page> | smileos") for the current route. */
export function PageTitle() {
  const pathname = usePathname();
  const { t } = useLocale();

  useEffect(() => {
    const entry = resolvePageTitle(pathname);
    if (entry === undefined) return;
    const title = entry ? `${t(entry.key, entry.fallback)} | ${BRAND_NAME}` : BRAND_NAME;
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    // Next.js can re-apply route metadata after navigation; keep the translated title.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname, t]);

  return null;
}
