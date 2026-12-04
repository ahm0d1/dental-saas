import { Suspense } from "react";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";
import ToothSpinner from "@/components/common/ToothSpinner";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Reset Password",
  description: "Set a new password for your dental clinic account",
};

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center flex-1">
          <ToothSpinner size={32} />
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
