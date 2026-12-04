import type { Metadata } from "next";
import { PublicBook } from "@/features/booking/public/PublicBook";
import { DEFAULT_OPEN_GRAPH } from "@/config/seo";

type Props = { params: Promise<{ slug: string }> };

type ClinicPreview = { name: string; phone: string | null };

/** Same API as the /api/public rewrite; cached 5 min so previews stay cheap. */
async function fetchClinic(slug: string): Promise<ClinicPreview | "missing" | null> {
  const api = process.env.API_PROXY_URL || "http://127.0.0.1:8000";
  try {
    const response = await fetch(`${api}/api/public/clinics/${encodeURIComponent(slug)}`, {
      headers: { Accept: "application/json", "Accept-Language": "ar" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (response.status === 404) return "missing";
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: ClinicPreview };
    return body.data ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const clinic = await fetchClinic(slug);

  if (clinic === "missing") {
    return { title: "حجز موعد", robots: { index: false, follow: false } };
  }
  if (!clinic) {
    return { title: "حجز موعد", robots: { index: true, follow: true } };
  }

  const title = `حجز موعد – ${clinic.name}`;
  const description = `احجز موعدك أونلاين في ${clinic.name}${clinic.phone ? ` · ${clinic.phone}` : ""}`;
  const url = `/book/${slug}`;

  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: { ...DEFAULT_OPEN_GRAPH, title, description, url },
  };
}

export default function BookPage() {
  return <PublicBook />;
}
