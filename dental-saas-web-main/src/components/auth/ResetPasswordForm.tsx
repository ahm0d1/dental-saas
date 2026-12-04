"use client";

import React, { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { apiClient, ApiError } from "@/lib/api";
import { ChevronLeftIcon, EyeCloseIcon, EyeIcon } from "@/icons";
import { useLocale } from "@/context/LocaleContext";

export default function ResetPasswordForm() {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const urlToken = searchParams.get("token");
    const urlEmail = searchParams.get("email");

    if (urlToken) setToken(urlToken);
    if (urlEmail) setEmail(urlEmail);

    // Keep the reset token out of the address bar and browser history (shared reception machines).
    if (urlToken || urlEmail) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    if (!token) {
      setErrorMessage(t("auth.tokenMissing", "Reset token is missing from the link."));
      return;
    }

    if (!email) {
      setFieldErrors((prev) => ({
        ...prev,
        email: t("auth.emailRequired", "Email is required"),
      }));
      return;
    }

    if (!password) {
      setFieldErrors((prev) => ({
        ...prev,
        password: t("auth.passwordRequired", "Password is required"),
      }));
      return;
    }

    if (password !== passwordConfirmation) {
      setFieldErrors((prev) => ({
        ...prev,
        password_confirmation: t("auth.passwordMismatch", "Passwords do not match"),
      }));
      return;
    }

    setIsSubmitting(true);

    try {
      await apiClient.post(
        "/auth/reset-password",
        {
          token,
          email,
          password,
          password_confirmation: passwordConfirmation,
        },
        { skipAuth: true }
      );
      setIsSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.isValidation() && err.errors) {
          const mapped: Record<string, string> = {};
          Object.entries(err.errors).forEach(([k, v]) => {
            if (v && v.length > 0) {
              mapped[k] = v[0];
            }
          });
          setFieldErrors(mapped);
          setErrorMessage(err.message || t("common.unexpectedError", "An unexpected error occurred. Please try again."));
        } else {
          setErrorMessage(err.getDisplayMessage());
        }
      } else {
        setErrorMessage(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 lg:w-1/2 w-full">
      <div className="w-full max-w-md mx-auto pt-6 mb-2">
        <Link
          href="/signin"
          className="inline-flex items-center text-sm font-medium text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
        >
          <ChevronLeftIcon className="w-5 h-5 ltr:mr-1 rtl:ml-1 rtl:rotate-180" />
          {t("auth.backToSignIn", "Back to sign in")}
        </Link>
      </div>

      <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto py-10">
        <div className="mb-6">
          <h1 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
            {t("auth.resetPasswordTitle", "Set New Password")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t(
              "auth.resetPasswordSubtitle",
              "Enter your email and choose a strong new password."
            )}
          </p>
        </div>

        {errorMessage && (
          <div className="p-4 mb-6 text-sm text-error-700 bg-error-50 border border-error-200 rounded-lg dark:bg-error-950/40 dark:text-error-400 dark:border-error-800">
            {errorMessage}
          </div>
        )}

        {isSuccess ? (
          <div className="p-5 text-sm text-success-700 bg-success-50 border border-success-200 rounded-lg dark:bg-success-950/40 dark:text-success-400 dark:border-success-800">
            <h4 className="font-semibold text-base mb-1">
              {t("auth.passwordUpdatedTitle", "Password updated!")}
            </h4>
            <p className="mb-4">
              {t(
                "auth.passwordUpdatedMessage",
                "Your password has been successfully reset. You can now sign in with your new credentials."
              )}
            </p>
            <Button
              className="w-full"
              size="md"
              onClick={() => router.push("/signin")}
            >
              {t("auth.goToSignIn", "Go to Sign In")}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="space-y-5">
              <div>
                <Label>
                  {t("auth.emailLabel", "Email Address")} <span className="text-error-500">*</span>
                </Label>
                <Input
                  type="email"
                  placeholder={t("auth.emailPlaceholder", "doctor@clinic.com")}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={!!fieldErrors.email}
                  hint={fieldErrors.email}
                  disabled={isSubmitting}
                  required
                />
              </div>

              <div>
                <Label>
                  {t("auth.newPasswordLabel", "New Password")} <span className="text-error-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    dir="auto"
                    className="ltr:pr-11 rtl:pl-11"
                    placeholder={t("auth.newPasswordPlaceholder", "Enter new password")}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    error={!!fieldErrors.password}
                    hint={fieldErrors.password}
                    disabled={isSubmitting}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute z-30 -translate-y-1/2 cursor-pointer ltr:right-4 rtl:left-4 top-1/2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                  >
                    {showPassword ? (
                      <EyeIcon className="w-5 h-5 fill-current" />
                    ) : (
                      <EyeCloseIcon className="w-5 h-5 fill-current" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <Label>
                  {t("auth.confirmPasswordLabel", "Confirm New Password")} <span className="text-error-500">*</span>
                </Label>
                <Input
                  type={showPassword ? "text" : "password"}
                  dir="auto"
                  placeholder={t("auth.confirmPasswordPlaceholder", "Confirm new password")}
                  value={passwordConfirmation}
                  onChange={(e) => setPasswordConfirmation(e.target.value)}
                  error={!!fieldErrors.password_confirmation}
                  hint={fieldErrors.password_confirmation}
                  disabled={isSubmitting}
                  required
                />
              </div>

              <div>
                <Button className="w-full" size="md" disabled={isSubmitting}>
                  {isSubmitting
                    ? t("auth.resettingPassword", "Resetting password...")
                    : t("auth.resetPasswordButton", "Set New Password")}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
