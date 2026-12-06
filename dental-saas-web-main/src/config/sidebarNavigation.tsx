import React from "react";
import { isModuleEnabled, type ClinicModule } from "@/lib/clinicModules";
import { hasPermission, PermissionAction } from "@/lib/permissions";
import { UserRole } from "@/types";
import {
  CalenderIcon,
  DocsIcon,
  DollarLineIcon,
  GridIcon,
  GroupIcon,
  ListIcon,
  PieChartIcon,
  TableIcon,
  UserCircleIcon,
  BoxIcon,
  TaskIcon,
  StethoscopeIcon,
  TimeIcon,
  ChatIcon,
} from "@/icons/index";

export type SidebarNavItem = {
  translationKey: string;
  name: string;
  path: string;
  icon: React.ReactNode;
  /** Extra route prefixes that should also mark this item active (e.g. /appointments/new). */
  activePaths?: string[];
  allowedRoles?: UserRole[];
  permissions?: PermissionAction[];
  /** Hidden when the platform admin turned this module off for the clinic. */
  module?: ClinicModule;
  /** Only this exact path highlights the item (so /whatsapp/inbox does not light up /whatsapp). */
  exact?: boolean;
};

export type SidebarNavCategory = {
  labelKey: string;
  defaultLabel: string;
  items: SidebarNavItem[];
};

/** Standalone home item — not part of any category. */
export const sidebarDashboardItem: SidebarNavItem = {
  icon: <GridIcon />,
  name: "Dashboard",
  translationKey: "nav.dashboard",
  path: "/",
};

/** Static sidebar categories in display order. */
export const sidebarNavCategories: SidebarNavCategory[] = [
  {
    labelKey: "nav.categoryClinic",
    defaultLabel: "Clinic",
    items: [
      {
        icon: <GroupIcon />,
        name: "Patients",
        translationKey: "nav.patients",
        path: "/patients",
      },
      {
        icon: <CalenderIcon />,
        name: "Appointments",
        translationKey: "nav.calendar",
        path: "/calendar",
        activePaths: ["/appointments"],
      },
      {
        icon: <DocsIcon />,
        name: "Booking requests",
        translationKey: "nav.bookingRequests",
        path: "/booking-requests",
        permissions: ["appointment:view"],
        module: "online_booking",
      },
      {
        icon: <TimeIcon />,
        name: "Waitlist",
        translationKey: "nav.waitlist",
        path: "/waitlist",
        permissions: ["waitlist:view"],
        module: "waitlist",
      },
      {
        icon: <ListIcon />,
        name: "Treatments",
        translationKey: "nav.treatments",
        path: "/treatments",
      },
      {
        icon: <BoxIcon />,
        name: "Inventory",
        translationKey: "nav.inventory",
        path: "/inventory",
        allowedRoles: ["owner", "doctor", "receptionist"],
        module: "inventory",
      },
      {
        icon: <TaskIcon />,
        name: "Lab works",
        translationKey: "nav.labWorks",
        path: "/lab-works",
        permissions: ["labWork:view"],
        module: "labs",
      },
      {
        icon: <StethoscopeIcon />,
        name: "Medicines",
        translationKey: "nav.medicines",
        path: "/medicines",
        permissions: ["medicine:manage"],
        module: "prescriptions",
      },
      {
        icon: <UserCircleIcon />,
        name: "Staff",
        translationKey: "nav.staff",
        path: "/staff",
        allowedRoles: ["owner"],
        permissions: ["staff:view"],
      },
      {
        icon: <ChatIcon />,
        name: "WhatsApp inbox",
        translationKey: "nav.whatsappInbox",
        path: "/whatsapp/inbox",
        allowedRoles: ["owner"],
        module: "whatsapp",
      },
      {
        icon: <DocsIcon />,
        name: "WhatsApp",
        translationKey: "nav.whatsapp",
        path: "/whatsapp",
        allowedRoles: ["owner"],
        module: "whatsapp",
        exact: true,
      },
    ],
  },
  {
    labelKey: "nav.categoryFinance",
    defaultLabel: "Finance",
    items: [
      {
        icon: <DocsIcon />,
        name: "Invoices",
        translationKey: "nav.invoices",
        path: "/invoices",
        allowedRoles: ["owner", "doctor", "receptionist"],
        permissions: ["invoice:view"],
      },
      {
        icon: <DollarLineIcon />,
        name: "Expenses",
        translationKey: "nav.expenses",
        path: "/expenses",
        permissions: ["expense:view"],
      },
      {
        icon: <TableIcon />,
        name: "Treasury",
        translationKey: "nav.treasury",
        path: "/treasury",
        permissions: ["treasury:view"],
        module: "treasury",
      },
    ],
  },
  {
    labelKey: "nav.categoryReports",
    defaultLabel: "Reports",
    items: [
      {
        icon: <PieChartIcon />,
        name: "Reports",
        translationKey: "nav.reports",
        path: "/reports",
        allowedRoles: ["owner", "doctor", "receptionist"],
        permissions: ["reports:view", "auditLog:view", "invoice:refund"],
      },
    ],
  },
];

export function filterNavItemByRole(
  item: SidebarNavItem,
  role: UserRole | null | undefined,
  granted?: Record<string, boolean> | null,
  disabledModules?: readonly string[] | null,
): boolean {
  if (item.module && !isModuleEnabled(disabledModules, item.module)) return false;
  if (granted && item.permissions?.length) {
    return item.permissions.some((permission) => hasPermission(role, permission, granted));
  }
  if (!item.allowedRoles) return true;
  return Boolean(role && item.allowedRoles.includes(role));
}

export function filterCategoryItems(
  category: SidebarNavCategory,
  role: UserRole | null | undefined,
  granted?: Record<string, boolean> | null,
  disabledModules?: readonly string[] | null,
): SidebarNavItem[] {
  return category.items.filter((item) => filterNavItemByRole(item, role, granted, disabledModules));
}
