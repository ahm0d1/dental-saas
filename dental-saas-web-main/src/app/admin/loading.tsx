import ToothSpinner from "@/components/common/ToothSpinner";

// Shown the moment a sidebar link is clicked. Pages render per request (nonce CSP),
// so without this boundary the screen stays frozen until the server responds.
export default function Loading() {
  return (
    <div className="flex items-center justify-center min-h-[400px]">
      <ToothSpinner size={32} />
    </div>
  );
}
