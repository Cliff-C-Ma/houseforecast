"use client";

import { useState } from "react";

interface Features {
  square_footage: number;
  bedrooms: number;
  bathrooms: number;
  year_built: number;
  lot_size: number;
  distance_to_city_center: number;
  school_rating: number;
}

const initialFeatures: Features = {
  square_footage: 1800,
  bedrooms: 3,
  bathrooms: 2,
  year_built: 2000,
  lot_size: 7500,
  distance_to_city_center: 4.0,
  school_rating: 7.5,
};

interface Props {
  onSubmit: (f: Features) => Promise<void>;
  submitting: boolean;
  error?: string | null;
}

export function FeatureForm({ onSubmit, submitting, error }: Props) {
  const [features, setFeatures] = useState<Features>(initialFeatures);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = (f: Features): Record<string, string> => {
    const e: Record<string, string> = {};
    if (f.square_footage <= 0) e.square_footage = "必须 > 0";
    if (f.bedrooms < 0 || f.bedrooms > 10) e.bedrooms = "0–10";
    if (f.bathrooms < 0 || f.bathrooms > 10) e.bathrooms = "0–10";
    if (f.year_built < 1800 || f.year_built > 2100) e.year_built = "1800–2100";
    if (f.lot_size < 0) e.lot_size = "必须 ≥ 0";
    if (f.distance_to_city_center < 0) e.distance_to_city_center = "必须 ≥ 0";
    if (f.school_rating < 0 || f.school_rating > 10) e.school_rating = "0–10";
    return e;
  };

  const handleChange = (key: keyof Features, value: string) => {
    const num = parseFloat(value) || 0;
    setFeatures((prev) => ({ ...prev, [key]: num }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = validate(features);
    setErrors(v);
    if (Object.keys(v).length === 0) {
      await onSubmit(features);
    }
  };

  const fields: { key: keyof Features; label: string; step?: string }[] = [
    { key: "square_footage", label: "建筑面积 (sq ft)" },
    { key: "bedrooms", label: "卧室数" },
    { key: "bathrooms", label: "浴室数", step: "0.5" },
    { key: "year_built", label: "建造年份" },
    { key: "lot_size", label: "地块面积 (sq ft)" },
    { key: "distance_to_city_center", label: "距市中心 (mi)", step: "0.1" },
    { key: "school_rating", label: "学校评分", step: "0.1" },
  ];

  return (
    <form onSubmit={handleSubmit} className="bg-card rounded-xl p-6 shadow-card border border-border" noValidate>
      <h2 className="text-lg font-semibold text-text-primary mb-4">房产特征</h2>

      {error && (
        <div role="alert" className="mb-4 p-3 rounded bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {fields.map((f) => (
          <div key={f.key}>
            <label htmlFor={f.key} className="block text-sm font-medium text-text-secondary mb-1">
              {f.label}
            </label>
            <input
              id={f.key}
              type="number"
              step={f.step || "1"}
              value={features[f.key]}
              onChange={(e) => handleChange(f.key, e.target.value)}
              aria-invalid={!!errors[f.key]}
              aria-describedby={errors[f.key] ? `${f.key}-err` : undefined}
              className={`w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary ${
                errors[f.key] ? "border-red-400" : "border-border"
              }`}
            />
            {errors[f.key] && (
              <p id={`${f.key}-err`} className="mt-1 text-xs text-red-600">
                {errors[f.key]}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="mt-6 flex items-center gap-4">
        <button
          type="submit"
          disabled={submitting}
          className="px-6 py-2 bg-primary text-white rounded-md text-sm font-medium hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        >
          {submitting ? "计算中..." : "获取估算"}
        </button>
      </div>
    </form>
  );
}

export type { Features };