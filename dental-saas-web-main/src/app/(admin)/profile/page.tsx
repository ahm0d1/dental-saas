"use client";

import React, { useEffect, useState } from "react";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import Badge from "@/components/ui/badge/Badge";
import Button from "@/components/ui/button/Button";
import { useAuth, useEnumLabels, useLocale, useRole, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { profileApi } from "@/features/profile/api/profileApi";
import { clinicApi } from "@/features/clinic/api/clinicApi";
import { ClinicLogo } from "@/components/common/ClinicLogo";
import Checkbox from "@/components/form/input/Checkbox";
import { useConfirm } from "@/components/ui/confirm-dialog";

export default function ProfilePage() {
  const { user, updateUser, refreshUser, isLoading: isAuthLoading } = useAuth();
  const { t, formatDate } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { getLabel } = useEnumLabels();
  const { isOwner } = useRole();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isSavingLightBg, setIsSavingLightBg] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isRemovingAvatar, setIsRemovingAvatar] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [logoError, setLogoError] = useState<string | null>(null);
  const [lightBgError, setLightBgError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Sync form state when user data is available
  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setEmail(user.email || "");
      setPhone(user.phone || "");
    }
  }, [user]);

  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user) return;

    setLogoError(null);
    setIsUploadingLogo(true);
    try {
      await clinicApi.uploadLogo(file);
      const refreshed = await refreshUser();
      if (refreshed) {
        updateUser(refreshed);
      }
      toast.success(t("profile.logoUpdateSuccess", "Clinic logo updated."));
    } catch (err) {
      setLogoError(err instanceof ApiError ? err.message : t("common.unexpectedError", "An unexpected error occurred."));
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleLightBgChange = async (next: boolean) => {
    if (!user?.tenant) return;
    const previousUser = user;
    setLightBgError(null);
    setIsSavingLightBg(true);
    updateUser({
      ...user,
      tenant: { ...user.tenant, logo_needs_light_bg: next },
    });
    try {
      await clinicApi.updateLogoNeedsLightBg(next);
      const refreshed = await refreshUser();
      if (refreshed) {
        updateUser(refreshed);
      }
      toast.success(t("profile.logoLightBgUpdateSuccess", "Logo background setting updated."));
    } catch (err) {
      updateUser(previousUser);
      setLightBgError(err instanceof ApiError ? err.message : t("common.unexpectedError", "An unexpected error occurred."));
    } finally {
      setIsSavingLightBg(false);
    }
  };

  const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setAvatarError(null);
    setIsUploadingAvatar(true);
    try {
      const res = await profileApi.uploadAvatar(file);
      if (res?.user) {
        updateUser(res.user);
      } else {
        const refreshed = await refreshUser();
        if (refreshed) {
          updateUser(refreshed);
        }
      }
      toast.success(t("profile.photoUpdateSuccess", "Profile photo updated."));
    } catch (err) {
      setAvatarError(
        err instanceof ApiError ? err.message : t("common.unexpectedError", "An unexpected error occurred.")
      );
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleAvatarRemove = async () => {
    if (!user?.avatar_url) return;
    const ok = await confirm({
      title: t("profile.photoRemoveConfirm", "Remove your profile photo?"),
      confirmLabel: t("common.remove", "Remove"),
    });
    if (!ok) return;

    setAvatarError(null);
    setIsRemovingAvatar(true);
    try {
      const res = await profileApi.removeAvatar();
      if (res?.user) {
        updateUser(res.user);
      } else {
        const refreshed = await refreshUser();
        if (refreshed) {
          updateUser(refreshed);
        }
      }
      toast.success(t("profile.photoRemoveSuccess", "Profile photo removed."));
    } catch (err) {
      setAvatarError(
        err instanceof ApiError ? err.message : t("common.unexpectedError", "An unexpected error occurred.")
      );
    } finally {
      setIsRemovingAvatar(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const trimmedPassword = password.trim();
    const trimmedConfirmPassword = confirmPassword.trim();

    // Client-side validations
    const errors: Record<string, string[]> = {};
    if (!trimmedName) {
      errors.name = [t("common.required", "This field is required")];
    }
    if (!trimmedEmail) {
      errors.email = [t("common.required", "This field is required")];
    }

    if (trimmedPassword) {
      if (trimmedPassword.length < 8) {
        errors.password = [
          t("auth.passwordTooShort", "Password must be at least 8 characters"),
        ];
      }
      if (trimmedPassword !== trimmedConfirmPassword) {
        errors.confirmPassword = [
          t("profile.passwordMismatch", "Passwords do not match."),
        ];
      }
    }

    const emailChanged = trimmedEmail.toLowerCase() !== (user?.email ?? "").toLowerCase();
    const needsCurrentPassword = Boolean(trimmedPassword) || emailChanged;
    if (needsCurrentPassword && !currentPassword) {
      errors.current_password = [
        t("profile.currentPasswordRequired", "Enter your current password to change your password or email."),
      ];
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await profileApi.updateProfile({
        name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone || null,
        password: trimmedPassword || null,
        ...(needsCurrentPassword ? { current_password: currentPassword } : {}),
      });

      if (res?.user) {
        updateUser(res.user);
      } else {
        await refreshUser();
      }

      setPassword("");
      setConfirmPassword("");
      setCurrentPassword("");
      toast.success(t("profile.updateSuccess", "Profile updated successfully."));
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
        }
      } else {
        setGeneralError(
          t("common.unexpectedError", "An unexpected error occurred. Please try again.")
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isAuthLoading && !user) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <ToothSpinner size={32} />
      </div>
    );
  }

  const displayName = user?.name || "Staff Member";
  const displayRole = user?.role ? getLabel("role", user.role) : "Staff";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {confirmDialog}
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-800 dark:text-white/90">
          {t("profile.title", "User Profile")}
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {t("profile.subtitle", "Manage your personal information, contact details, and security settings.")}
        </p>
      </div>

      {/* Overview Card */}
      <div className="p-5 bg-white border border-gray-200 rounded-xl dark:bg-gray-900 dark:border-gray-800 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {user?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatar_url}
                alt=""
                className="h-16 w-16 rounded-full object-cover border border-gray-200 dark:border-gray-700 shrink-0"
              />
            ) : (
              <span className="flex items-center justify-center font-bold text-white bg-brand-500 rounded-full h-16 w-16 text-xl shadow-xs shrink-0">
                {initial}
              </span>
            )}
            <div>
              <h2 className="text-lg font-semibold text-gray-800 dark:text-white">
                {displayName}
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {user?.email}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <Badge color="primary" size="sm">
                  {displayRole}
                </Badge>
                {user?.tenant?.name && (
                  <Badge color="light" size="sm">
                    {user.tenant.name}
                  </Badge>
                )}
                {user?.created_at && (
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t("profile.memberSince", "Member Since")}: {formatDate(user.created_at)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="p-5 bg-white border border-gray-200 rounded-xl dark:bg-gray-900 dark:border-gray-800 shadow-xs sm:p-6">
        <h3 className="text-base font-semibold text-gray-800 dark:text-white">
          {t("profile.profilePhoto", "Profile Photo")}
        </h3>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
          {t("profile.profilePhotoDesc", "Upload a photo for your account. JPG, PNG, or WebP, max 2 MB.")}
        </p>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
          {user?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatar_url}
              alt=""
              className="h-20 w-20 rounded-full object-cover border border-gray-200 dark:border-gray-700"
            />
          ) : (
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-500 text-2xl font-bold text-white">
              {initial}
            </span>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">
              {isUploadingAvatar
                ? t("profile.uploadingPhoto", "Uploading...")
                : t("profile.changePhoto", "Change photo")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={isUploadingAvatar || isRemovingAvatar}
                onChange={handleAvatarUpload}
              />
            </label>
            {user?.avatar_url && (
              <button
                type="button"
                onClick={handleAvatarRemove}
                disabled={isUploadingAvatar || isRemovingAvatar}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                {isRemovingAvatar
                  ? t("profile.saving", "Saving...")
                  : t("profile.removePhoto", "Remove photo")}
              </button>
            )}
          </div>
        </div>
        {avatarError && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{avatarError}</p>}
      </div>

      {isOwner && (
        <div className="p-5 bg-white border border-gray-200 rounded-xl dark:bg-gray-900 dark:border-gray-800 shadow-xs sm:p-6">
          <h3 className="text-base font-semibold text-gray-800 dark:text-white">
            {t("profile.clinicBranding", "Clinic Branding")}
          </h3>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {t(
              "profile.clinicBrandingDesc",
              "Upload your clinic logo. It appears in the top-left sidebar and mobile header for your staff."
            )}
          </p>
          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-4">
              <ClinicLogo variant="full" width={200} height={60} className="h-16 w-auto max-w-[220px] object-contain" />
            </div>
            <div className="space-y-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">
                {isUploadingLogo ? t("profile.uploadingLogo", "Uploading...") : t("profile.uploadLogo", "Replace clinic logo")}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={isUploadingLogo}
                  onChange={handleLogoUpload}
                />
              </label>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t("profile.logoHint", "PNG, JPG, or WebP. Max 2 MB.")}
              </p>
              {logoError && <p className="text-xs text-rose-600 dark:text-rose-400">{logoError}</p>}
              <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <Checkbox
                  checked={Boolean(user?.tenant?.logo_needs_light_bg)}
                  disabled={isSavingLightBg || !user?.tenant}
                  onChange={handleLightBgChange}
                />
                {t("profile.logoNeedsLightBg", "Logo needs a light background")}
              </label>
              {lightBgError && <p className="text-xs text-rose-600 dark:text-rose-400">{lightBgError}</p>}
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Form */}
      <div className="p-5 bg-white border border-gray-200 rounded-xl dark:bg-gray-900 dark:border-gray-800 shadow-xs sm:p-6">
        <FormErrorAlert message={generalError} errors={fieldErrors} />

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Section: Personal Info */}
          <div>
            <h3 className="text-base font-semibold text-gray-800 dark:text-white">
              {t("profile.personalInfo", "Personal Information")}
            </h3>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {t("profile.personalInfoDesc", "Update your personal and contact details.")}
            </p>

            <div className="grid grid-cols-1 gap-4 mt-4 sm:grid-cols-2">
              {/* Full Name */}
              <FormField
                label={t("profile.name", "Full Name")}
                required
                error={fieldErrors.name}
              >
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("profile.namePlaceholder", "Enter your full name")}
                  className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
                />
              </FormField>

              {/* Email */}
              <FormField
                label={t("profile.email", "Email Address")}
                required
                error={fieldErrors.email}
              >
                <input
                  type="email"
                  required
                  maxLength={255}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("profile.emailPlaceholder", "user@clinic.com")}
                  className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
                />
              </FormField>

              {/* Phone */}
              <FormField
                label={t("profile.phone", "Phone Number")}
                error={fieldErrors.phone}
              >
                <input
                  type="tel"
                  maxLength={50}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t("profile.phonePlaceholder", "+1 (555) 000-0000")}
                  className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
                />
              </FormField>
            </div>
          </div>

          <hr className="border-gray-100 dark:border-gray-800" />

          {/* Section: Security */}
          <div>
            <h3 className="text-base font-semibold text-gray-800 dark:text-white">
              {t("profile.security", "Security & Password")}
            </h3>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {t("profile.securityDesc", "Update your password. Leave blank if you don't wish to change it.")}
            </p>

            <div className="grid grid-cols-1 gap-4 mt-4 sm:grid-cols-2">
              {/* Current Password */}
              <FormField
                label={t("profile.currentPassword", "Current Password")}
                error={fieldErrors.current_password}
                className="sm:col-span-2"
              >
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t("profile.currentPasswordPlaceholder", "Required to change your password or email")}
                  className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
                />
              </FormField>

              {/* New Password */}
              <FormField
                label={t("profile.newPassword", "New Password")}
                error={fieldErrors.password}
              >
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("profile.newPasswordPlaceholder", "Enter new password (optional)")}
                  className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
                />
              </FormField>

              {/* Confirm Password */}
              <FormField
                label={t("profile.confirmPassword", "Confirm New Password")}
                error={fieldErrors.confirmPassword}
              >
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t("profile.confirmPasswordPlaceholder", "Confirm your new password")}
                  className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
                />
              </FormField>
            </div>
          </div>

          {/* Submit */}
          <div className="flex items-center justify-end pt-2">
            <Button
              size="md"
              disabled={isSubmitting}
              className="flex items-center gap-2"
            >
              {isSubmitting && <ToothSpinner size={16} />}
              <span>
                {isSubmitting
                  ? t("profile.saving", "Saving...")
                  : t("profile.saveChanges", "Save Changes")}
              </span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
