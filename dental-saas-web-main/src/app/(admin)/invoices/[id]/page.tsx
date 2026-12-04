"use client";

import React, { use, Suspense } from "react";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { InvoiceDetailView } from "@/features/invoices/components/InvoiceDetailView";

interface InvoiceDetailPageProps {
  params: Promise<{ id: string }>;
}

function InvoiceDetailPageContent({ params }: InvoiceDetailPageProps) {
  const resolvedParams = use(params);
  return <InvoiceDetailView invoiceId={resolvedParams.id} />;
}

export default function InvoiceDetailPage({ params }: InvoiceDetailPageProps) {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={6} columns={3} />
        </div>
      }
    >
      <InvoiceDetailPageContent params={params} />
    </Suspense>
  );
}
