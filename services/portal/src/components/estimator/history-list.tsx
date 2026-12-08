"use client";

import { useEffect, useState } from "react";

interface HistoryRecord {
  record_id: string;
  predicted_price: number;
  features: {
    square_footage: number;
    bedrooms: number;
    bathrooms: number;
  };
  created_at: string;
}

function extractRecords(data: unknown): HistoryRecord[] {
  if (Array.isArray(data)) return data as HistoryRecord[];
  if (data && typeof data === "object") {
    const obj = data as { records?: HistoryRecord[] };
    if (Array.isArray(obj.records)) return obj.records;
  }
  return [];
}

export function HistoryListPreview() {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/bff/api/history?limit=5")
      .then((r) => r.json())
      .then((data) => setRecords(extractRecords(data)))
      .catch(() => setRecords([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-text-secondary">加载中…</p>;
  if (records.length === 0) return <p className="text-sm text-text-secondary">暂无历史记录</p>;

  return (
    <ul className="space-y-2">
      {records.map((r) => (
        <li key={r.record_id} className="bg-card rounded-lg p-3 shadow-card border border-border text-sm">
          <div className="flex justify-between">
            <span className="font-medium text-primary">
              ${Math.round(r.predicted_price).toLocaleString()}
            </span>
            <span className="text-text-secondary text-xs">
              {r.created_at?.slice(0, 10) || ""}
            </span>
          </div>
          <p className="text-xs text-text-secondary mt-1">
            {r.features?.square_footage ?? "—"} sq ft · {r.features?.bedrooms ?? "—"}bd · {r.features?.bathrooms ?? "—"}ba
          </p>
        </li>
      ))}
    </ul>
  );
}