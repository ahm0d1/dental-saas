"use client";
import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSidebar } from "../context/SidebarContext";
import { useLocale } from "@/context/LocaleContext";
import { useAuth } from "@/context/AuthContext";
import { useCan, useModuleEnabled, useRole } from "@/hooks";
import { useTreasuryStatus } from "@/features/treasury/hooks/useTreasuryStatus";
import { useBookingAlerts } from "@/features/booking/useBookingAlerts";
import { ClinicThemeSettings } from "@/features/clinic/theme/ClinicThemeSettings";
import { useClinicLogo } from "@/hooks/useClinicLogo";
import {
  filterCategoryItems,
  filterNavItemByRole,
  sidebarDashboardItem,
  sidebarNavCategories,
  SidebarNavItem,
} from "@/config/sidebarNavigation";

function ClinicInitial({ initial }: { initial: string }) {
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-(--clinic-sidebar-active) font-bold text-(--clinic-sidebar-active-foreground)">
      {initial}
    </span>
  );
}

function LogoOnSidebar({
  src,
  alt,
  className,
  needsLightBg,
  fillHeight = false,
}: {
  src: string;
  alt: string;
  className: string;
  needsLightBg: boolean;
  fillHeight?: boolean;
}) {
  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} />
  );

  if (!needsLightBg) {
    return image;
  }

  return (
    <span className={`inline-flex max-w-full rounded-lg bg-white p-1 ${fillHeight ? "h-full min-w-0 self-stretch" : ""}`}>
      {image}
    </span>
  );
}

const AppSidebar: React.FC = () => {
  const { isExpanded, isMobileOpen, isHovered, setIsHovered } = useSidebar();
  const { t } = useLocale();
  const { logoUrl, iconUrl, isWide, needsLightBg, hasCustomLogo, name } = useClinicLogo();
  const initial = name.trim().charAt(0).toUpperCase();
  const { role } = useRole();
  const { user } = useAuth();
  const granted = user?.permissions;
  const disabledModules = user?.tenant?.disabled_modules;
  const canViewTreasury = useCan("treasury:view");
  const canViewAppointments = useCan("appointment:view");
  const portalOn = useModuleEnabled("online_booking");
  const canViewBookings = canViewAppointments && portalOn;
  const treasuryStatus = useTreasuryStatus(canViewTreasury);
  const bookingAlerts = useBookingAlerts(canViewBookings);
  const pendingCount = treasuryStatus.data?.pending_count_dates.length ?? 0;
  const bookingCount = bookingAlerts?.pending_requests ?? 0;
  const pathname = usePathname();
  const [pressedPath, setPressedPath] = useState<string | null>(null);
  const [trackedPathname, setTrackedPathname] = useState(pathname);
  if (pathname !== trackedPathname) {
    setTrackedPathname(pathname);
    setPressedPath(null);
  }

  const showLabels = isExpanded || isHovered || isMobileOpen;
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const placed = useRef<{ path: string; y: number; x: number; w: number; h: number } | null>(null);

  const isActive = useCallback(
    (path: string, activePaths: string[] = [], exact = false) => {
      if (pressedPath) return path === pressedPath;
      if (path === "/") return pathname === "/";
      if (exact) return pathname === path;
      return [path, ...activePaths].some((p) => pathname === p || pathname.startsWith(`${p}/`));
    },
    [pathname, pressedPath]
  );

  const moveIndicator = useCallback((target: HTMLElement) => {
    const nav = navRef.current;
    const indicator = indicatorRef.current;
    if (!nav || !indicator) return;

    const navRect = nav.getBoundingClientRect();
    const itemRect = target.getBoundingClientRect();
    const y = Math.round(itemRect.top - navRect.top);
    const x = Math.round(itemRect.left - navRect.left);
    const w = Math.round(itemRect.width);
    const h = Math.round(itemRect.height);
    const nextPath = target.dataset.navPath ?? "";
    const previous = placed.current;
    const pathChanged = previous !== null && previous.path !== nextPath;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fill = indicator.firstElementChild as HTMLElement | null;

    indicator.style.transition = "none";
    indicator.style.left = `${x}px`;
    indicator.style.width = `${w}px`;
    indicator.style.height = `${h}px`;
    indicator.style.transform = `translateY(${y}px)`;
    indicator.style.opacity = "1";
    nav.dataset.indicator = "on";
    placed.current = { path: nextPath, y, x, w, h };

    if (!pathChanged || reduce || !fill) return;

    fill.style.animation = "none";
    fill.style.transform = "scaleX(0)";
    fill.offsetHeight;
    fill.style.transform = "";
    fill.style.animation = "";
  }, []);

  const renderNavLink = (nav: SidebarNavItem, options?: { emphasize?: boolean }) => {
    const active = isActive(nav.path, nav.activePaths, nav.exact);
    const emphasize = options?.emphasize ?? false;

    return (
      <Link
        href={nav.path}
        aria-current={active ? "page" : undefined}
        data-active={active ? "true" : undefined}
        data-nav-path={nav.path}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          if (active) return;
          setPressedPath(nav.path);
          moveIndicator(event.currentTarget);
        }}
        className={`menu-item group relative max-lg:rounded-full ${
          active ? "menu-item-active" : "menu-item-inactive"
        } ${showLabels ? "" : "justify-center"} ${emphasize && !active ? "font-semibold" : ""}`}
      >
        <span className={`shrink-0 ${active ? "menu-item-icon-active" : "menu-item-icon-inactive"}`}>
          {nav.icon}
        </span>
        {showLabels && <span className="menu-item-text">{t(nav.translationKey, nav.name)}</span>}
        {nav.path === "/booking-requests" && bookingCount > 0 && (
          <span
            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold leading-none text-white ${
              showLabels ? "ms-auto" : "absolute end-1 top-1"
            }`}
            aria-label={t("notifications.requestCount", "{count} booking requests").replace("{count}", String(bookingCount))}
          >
            {bookingCount > 99 ? "99+" : bookingCount}
          </span>
        )}
        {nav.path === "/treasury" && pendingCount > 0 && (
          <span
            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold leading-none text-white ${
              showLabels ? "ms-auto" : "absolute end-1 top-1"
            }`}
            aria-label={t("treasury.pendingBadge", "{count} days need a cash count").replace(
              "{count}",
              String(pendingCount),
            )}
          >
            {pendingCount}
          </span>
        )}
      </Link>
    );
  };

  const visibleCategories = sidebarNavCategories
    .map((category) => ({
      ...category,
      items: filterCategoryItems(category, role, granted, disabledModules),
    }))
    .filter((category) => category.items.length > 0);

  const showDashboard = filterNavItemByRole(sidebarDashboardItem, role, granted);
  const itemCount =
    (showDashboard ? 1 : 0) + visibleCategories.reduce((count, category) => count + category.items.length, 0);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const sync = () => {
      const current = nav.querySelector<HTMLElement>("[data-active='true']");
      if (!current) return;
      moveIndicator(current);
    };

    sync();
    const observer = new ResizeObserver(() => sync());
    observer.observe(nav);
    return () => observer.disconnect();
  }, [pressedPath, pathname, showLabels, isExpanded, isHovered, isMobileOpen, itemCount, moveIndicator]);

  return (
    <aside
      className={`fixed top-16 bottom-0 start-0 z-50 flex flex-col overflow-hidden bg-(--clinic-sidebar) text-(--clinic-sidebar-foreground) transition-all duration-300 ease-in-out lg:top-0 lg:bottom-auto lg:h-screen print:hidden
  ${
    isExpanded || isMobileOpen
      ? "w-[270px]"
      : isHovered
        ? "w-[270px]"
        : "w-[90px]"
  }
  ${
    isMobileOpen
      ? "translate-x-0"
      : "max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full"
  }`}
      onMouseEnter={() => !isExpanded && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div
        className={`flex px-5 py-7 ${
          !isExpanded && !isHovered ? "lg:justify-center" : "justify-start"
        }`}
      >
        <Link
          href="/"
          className={showLabels ? "flex h-12 w-full min-w-0 items-center gap-3" : "inline-flex"}
        >
          {showLabels ? (
            hasCustomLogo && logoUrl ? (
              isWide ? (
                <LogoOnSidebar
                  src={logoUrl}
                  alt={name}
                  needsLightBg={needsLightBg}
                  className="h-full w-auto max-w-full self-stretch object-contain object-left rtl:object-right"
                  fillHeight
                />
              ) : (
                <>
                  <LogoOnSidebar
                    src={logoUrl}
                    alt=""
                    needsLightBg={needsLightBg}
                    className="h-10 w-10 shrink-0 object-contain"
                  />
                  <span className="min-w-0 truncate font-semibold text-(--clinic-sidebar-foreground)">
                    {name}
                  </span>
                </>
              )
            ) : (
              <>
                <ClinicInitial initial={initial} />
                <span className="min-w-0 truncate font-semibold text-(--clinic-sidebar-foreground)">
                  {name}
                </span>
              </>
            )
          ) : iconUrl ? (
            <LogoOnSidebar
              src={iconUrl}
              alt={name}
              needsLightBg={needsLightBg}
              className="h-10 w-10 object-contain rounded-lg"
            />
          ) : (
            <ClinicInitial initial={initial} />
          )}
        </Link>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-x-clip overflow-y-auto overscroll-contain pt-5 pb-8 touch-pan-y duration-300 ease-linear no-scrollbar">
        <nav ref={navRef} className="sidebar-nav relative mb-6 flex flex-col ps-5 pe-3 lg:pe-0">
          <span ref={indicatorRef} aria-hidden className="sidebar-active-indicator">
            <span className="sidebar-active-indicator-fill rounded-s-full max-lg:rounded-full" />
          </span>
          {showDashboard && (
            <div className="mb-1">
              <ul className="flex flex-col gap-1 pe-0">
                <li>{renderNavLink(sidebarDashboardItem, { emphasize: true })}</li>
              </ul>
              <div
                className={`my-4 border-t border-(--clinic-sidebar-border) ${
                  !showLabels ? "mx-1" : ""
                }`}
                role="separator"
              />
            </div>
          )}

          <div className="flex flex-col gap-6">
            {visibleCategories.map((category, categoryIndex) => (
              <div key={category.labelKey}>
                {showLabels ? (
                  <p className="relative z-[1] mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-(--clinic-sidebar-muted)">
                    {t(category.labelKey, category.defaultLabel)}
                  </p>
                ) : categoryIndex > 0 ? (
                  <div
                    className="mb-2 border-t border-(--clinic-sidebar-border) lg:block hidden"
                    aria-hidden
                  />
                ) : null}
                <ul className="flex flex-col gap-1 pe-0">
                  {category.items.map((nav) => (
                    <li key={nav.translationKey}>{renderNavLink(nav)}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </nav>
        <div className="px-5">
          <ClinicThemeSettings collapsed={!showLabels} />
        </div>
      </div>
    </aside>
  );
};

export default AppSidebar;
