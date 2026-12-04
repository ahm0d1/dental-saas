"use client";

import React, { useState } from "react";
import Link from "next/link";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { apiClient, ApiError } from "@/lib/api";
import { ChevronLeftIcon } from "@/icons";
import { useLocale } from "@/context/LocaleContext";

export default function ForgotPasswordForm() {
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage(t("auth.emailRequired", "Please enter your email address."));
      return;
    }

    setIsSubmitting(true);

    try {
      await apiClient.post(
        "/auth/forgot-password",
        { email: email.trim() },
        { skipAuth: true }
      );
      setIsSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.getDisplayMessage());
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
            {t("auth.forgotPasswordTitle", "Reset Password")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t(
              "auth.forgotPasswordSubtitle",
              "Enter your account email to receive a password reset link."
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
              {t("auth.checkInboxTitle", "Check your inbox")}
            </h4>
            <p className="mb-4">
              {t(
                "auth.checkInboxMessage",
                "If an account with this email exists, a password reset link has been dispatched."
              )}
            </p>
            <Link
              href="/signin"
              className="inline-block text-brand-600 font-medium hover:underline dark:text-brand-400"
            >
              {t("auth.returnToSignIn", "Return to sign in")}
            </Link>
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
                  disabled={isSubmitting}
                  autoComplete="email"
                  required
                />
              </div>

              <div>
                <Button className="w-full" size="md" disabled={isSubmitting}>
                  {isSubmitting
                    ? t("auth.sendingResetLink", "Sending reset link...")
                    : t("auth.sendResetLink", "Send Reset Link")}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
