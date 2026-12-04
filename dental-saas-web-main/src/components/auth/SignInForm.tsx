"use client";

import React, { useState } from "react";
import Link from "next/link";
import Checkbox from "@/components/form/input/Checkbox";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { EyeCloseIcon, EyeIcon } from "@/icons";
import { useAuth } from "@/context/AuthContext";
import { useLocale } from "@/context/LocaleContext";
import { ApiError } from "@/lib/api";

export default function SignInForm() {
  const { login } = useAuth();
  const { t } = useLocale();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    if (!email.trim()) {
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

    setIsSubmitting(true);

    try {
      await login({ email: email.trim(), password, remember });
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
          setGeneralError(err.message || t("auth.invalidCredentials", "Invalid credentials provided."));
        } else {
          setGeneralError(err.getDisplayMessage());
        }
      } else {
        setGeneralError(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 lg:w-1/2 w-full">
      <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto py-10">
        <div className="mb-6">
          <h1 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
            {t("auth.signInTitle", "Sign In to Clinic Portal")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("auth.signInSubtitle", "Enter your clinic staff credentials to access your dashboard.")}
          </p>
        </div>

        {generalError && (
          <div className="p-4 mb-6 text-sm text-error-700 bg-error-50 border border-error-200 rounded-lg dark:bg-error-950/40 dark:text-error-400 dark:border-error-800">
            {generalError}
          </div>
        )}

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
                autoComplete="email"
                required
              />
            </div>

            <div>
              <Label>
                {t("auth.passwordLabel", "Password")} <span className="text-error-500">*</span>
              </Label>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}                  className="ltr:pr-11 rtl:pl-11"
                  placeholder={t("auth.passwordPlaceholder", "Enter your password")}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={!!fieldErrors.password}
                  hint={fieldErrors.password}
                  disabled={isSubmitting}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute z-30 -translate-y-1/2 cursor-pointer ltr:right-4 rtl:left-4 top-1/2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                  aria-label={
                    showPassword
                      ? t("auth.hidePassword", "Hide password")
                      : t("auth.showPassword", "Show password")
                  }
                >
                  {showPassword ? (
                    <EyeIcon className="w-5 h-5 fill-current" />
                  ) : (
                    <EyeCloseIcon className="w-5 h-5 fill-current" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <Checkbox checked={remember} onChange={setRemember} disabled={isSubmitting} />
                <span className="block font-normal text-gray-700 text-theme-sm dark:text-gray-400">
                  {t("auth.rememberMe", "Keep me logged in")}
                </span>
              </div>
              <Link
                href="/forgot-password"
                className="text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400"
              >
                {t("auth.forgotPassword", "Forgot password?")}
              </Link>
            </div>

            <div>
              <Button className="w-full" size="md" disabled={isSubmitting}>
                {isSubmitting
                  ? t("auth.signingIn", "Signing in...")
                  : t("auth.signInButton", "Sign in")}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
