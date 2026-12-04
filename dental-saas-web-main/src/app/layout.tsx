import type { Metadata } from "next";
import { headers } from "next/headers";
import { Outfit, Cairo } from "next/font/google";
import "./globals.css";

import { SidebarProvider } from "@/context/SidebarContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { AuthProvider } from "@/context/AuthContext";
import { ClinicThemeProvider } from "@/features/clinic/theme/ClinicThemeProvider";
import { LocaleProvider } from "@/context/LocaleContext";
import { ToastProvider } from "@/context/ToastContext";
import { QueryProvider } from "@/context/QueryProvider";
import { BRAND_NAME } from "@/constants/branding";
import { PageTitle } from "@/components/common/PageTitle";
import { NumberInputWheelGuard } from "@/components/common/NumberInputWheelGuard";
import { DEFAULT_OPEN_GRAPH, SITE_DESCRIPTION, SITE_URL } from "@/config/seo";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  variable: "--font-cairo",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: BRAND_NAME,
    template: `%s | ${BRAND_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: BRAND_NAME,
  openGraph: { ...DEFAULT_OPEN_GRAPH, title: BRAND_NAME, description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image" },
  // Private by default: only pages that opt in (home, sign in, booking) are indexable.
  robots: { index: false, follow: false },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Set by src/proxy.ts; reading headers also makes every page render per request, so each gets a fresh nonce.
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var saved=localStorage.getItem("dental_app_locale");var locale=(saved==="en"||saved==="ar")?saved:(navigator.language.slice(0,2)==="ar"?"ar":"en");document.documentElement.lang=locale;document.documentElement.dir=locale==="ar"?"rtl":"ltr";}catch(e){}})();`,
          }}
        />
      </head>
      <body className={`${outfit.className} ${cairo.variable} dark:bg-gray-900`}>
        <LocaleProvider>
          <PageTitle />
          <NumberInputWheelGuard />
          <ThemeProvider>
            {/* QueryProvider wraps AuthProvider so sign-out can clear the query cache. */}
            <QueryProvider>
              <AuthProvider>
                <ClinicThemeProvider>
                  <ToastProvider>
                    <SidebarProvider>{children}</SidebarProvider>
                  </ToastProvider>
                </ClinicThemeProvider>
              </AuthProvider>
            </QueryProvider>
          </ThemeProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
