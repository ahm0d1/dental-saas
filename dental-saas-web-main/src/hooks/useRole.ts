"use client";

import { useAuth } from "@/context/AuthContext";
import { UserRole } from "@/types";

export interface RoleState {
  role: UserRole | null;
  isOwner: boolean;
  isDoctor: boolean;
  isReceptionist: boolean;
}

/**
 * Hook to inspect current logged-in user role flags easily.
 */
export function useRole(): RoleState {
  const { user } = useAuth();
  const role = user?.role ?? null;

  return {
    role,
    isOwner: role === "owner",
    isDoctor: role === "doctor",
    isReceptionist: role === "receptionist",
  };
}
