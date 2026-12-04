import SignInForm from "@/components/auth/SignInForm";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to access your dental clinic management portal",
  robots: { index: true, follow: false },
};

export default function SignIn() {
  return <SignInForm />;
}
