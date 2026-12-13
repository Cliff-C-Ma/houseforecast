"use client";

export function RetryButton({ label = "重新加载" }: { label?: string }) {
  return (
    <button
      onClick={() => window.location.reload()}
      className="text-primary hover:underline text-sm"
    >
      {label}
    </button>
  );
}