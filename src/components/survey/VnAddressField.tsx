"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import {
  formatVnAddress,
  isVnAddressComplete,
  loadVnAdminDataset,
  parseVnAddress,
  VIETNAM_PROVINCE_LIST,
  type VnAddressParts,
  type VnAdminDataset,
} from "@/lib/provinces";
import {
  SearchableCombobox,
  type SearchableComboboxOption,
} from "./SearchableCombobox";

export interface VnAddressFieldProps {
  questionId: string;
  value: string;
  required?: boolean;
  showValidation?: boolean;
  isDark?: boolean;
  accentColor?: string;
  inputSurfaceStyle?: React.CSSProperties;
  onChange: (formattedAddress: string, isComplete: boolean) => void;
}

export function VnAddressField({
  questionId,
  value,
  required = false,
  showValidation = false,
  isDark = false,
  accentColor = "#0b6b35",
  inputSurfaceStyle,
  onChange,
}: VnAddressFieldProps) {
  const streetInputRef = useRef<HTMLInputElement | null>(null);
  const [dataset, setDataset] = useState<VnAdminDataset | null>(null);
  const [wantDataset, setWantDataset] = useState<boolean>(() => Boolean(value));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [parts, setParts] = useState<VnAddressParts>(() => parseVnAddress(value, null));
  const [syncedValue, setSyncedValue] = useState<string>(value);
  const [syncedDatasetVersion, setSyncedDatasetVersion] = useState<string | null>(null);

  const loadingDataset = wantDataset && !dataset && !loadError;

  const ensureDatasetLoaded = useCallback(() => {
    setWantDataset(true);
  }, []);

  // Sync external `value` changes (e.g. draft hydrate or reset) cleanly during render
  if (value !== syncedValue) {
    setSyncedValue(value);
    setParts(parseVnAddress(value, dataset?.provinces ?? null));
    if (value && !wantDataset) {
      setWantDataset(true);
    }
  } else if (dataset && dataset.v !== syncedDatasetVersion) {
    setSyncedDatasetVersion(dataset.v);
    if (value && !parts.ward) {
      const reparsed = parseVnAddress(value, dataset.provinces);
      if (reparsed.ward || reparsed.province !== parts.province) {
        setParts(reparsed);
      }
    }
  }

  // Lazy-load static Nested JSON once on interaction or prefill
  useEffect(() => {
    if (!wantDataset || dataset) return;
    let active = true;
    loadVnAdminDataset()
      .then((loaded) => {
        if (!active) return;
        setDataset(loaded);
        setLoadError(null);
      })
      .catch(() => {
        if (!active) return;
        setLoadError("Không tải được danh sách Phường/Xã. Bạn vẫn có thể thử lại.");
      });
    return () => {
      active = false;
    };
  }, [wantDataset, dataset, retryTick]);

  const provinceOptions = useMemo<SearchableComboboxOption[]>(() => {
    if (dataset?.provinces?.length) {
      return dataset.provinces.map((p) => ({
        value: p.n,
        label: p.n,
        hint: p.m,
        aliases: p.a,
        group: p.p ? "pinned" : "regular",
      }));
    }
    return VIETNAM_PROVINCE_LIST.map((p) => ({
      value: p.name,
      label: p.name,
      hint: p.mergedFrom,
      aliases: p.aliases,
      group: p.pinned ? "pinned" : "regular",
    }));
  }, [dataset]);

  const selectedProvinceRecord = useMemo(() => {
    if (!parts.province || !dataset?.provinces) return null;
    return dataset.provinces.find((p) => p.n === parts.province) ?? null;
  }, [dataset, parts.province]);

  const wardOptions = useMemo<SearchableComboboxOption[]>(() => {
    if (!selectedProvinceRecord) return [];
    return selectedProvinceRecord.w.map((wardName) => ({
      value: wardName,
      label: wardName,
    }));
  }, [selectedProvinceRecord]);

  const commitParts = useCallback(
    (next: VnAddressParts) => {
      setParts(next);
      const formatted = formatVnAddress(next);
      setSyncedValue(formatted);
      onChange(formatted, isVnAddressComplete(next));
    },
    [onChange],
  );

  const handleProvinceChange = (nextProvince: string) => {
    ensureDatasetLoaded();
    // Strict dependent state: changing province ALWAYS clears ward to avoid mismatched pairs
    const nextParts: VnAddressParts = {
      province: nextProvince,
      ward: nextProvince === parts.province ? parts.ward : "",
      street: parts.street,
    };
    commitParts(nextParts);
  };

  const handleWardChange = (nextWard: string) => {
    const nextParts: VnAddressParts = {
      ...parts,
      ward: nextWard,
    };
    commitParts(nextParts);
    // Auto-focus specific street address immediately after choosing Phường/Xã
    if (nextWard) {
      window.setTimeout(() => {
        streetInputRef.current?.focus();
      }, 30);
    }
  };

  const handleStreetChange = (nextStreet: string) => {
    commitParts({
      ...parts,
      street: nextStreet,
    });
  };

  const missingProvince = Boolean(showValidation && required && !parts.province.trim());
  const missingWard = Boolean(showValidation && required && parts.province.trim() && !parts.ward.trim());
  const missingStreet = Boolean(showValidation && required && !parts.street.trim());
  const fullPreview = formatVnAddress(parts);

  return (
    <div className="space-y-3" data-vn-address={questionId}>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {/* Level 1: 34 Provinces / Cities (Post-merger 07/2025) */}
        <div className="min-w-0 space-y-1">
          <span
            className="block text-xs font-semibold"
            style={{ color: isDark ? "#cbd5e1" : "#475569" }}
          >
            1. Tỉnh / Thành phố (sau sáp nhập)
            {required && <span className="ml-0.5 text-red-500">*</span>}
          </span>
          <SearchableCombobox
            value={parts.province}
            options={provinceOptions}
            onChange={handleProvinceChange}
            onInteract={ensureDatasetLoaded}
            placeholder="Chọn Tỉnh / Thành phố..."
            searchPlaceholder="Gõ tên tỉnh, TP hoặc viết tắt (VD: hcm, hn, binh thuan)..."
            ariaLabel="Tỉnh / Thành phố"
            isDark={isDark}
            accentColor={accentColor}
            invalid={missingProvince}
            testId={`${questionId}-province`}
          />
        </div>

        {/* Level 2: Wards / Communes / Special Zones (dependent on Province) */}
        <div className="min-w-0 space-y-1">
          <span
            className="block text-xs font-semibold"
            style={{ color: isDark ? "#cbd5e1" : "#475569" }}
          >
            2. Phường / Xã / Đặc khu
            {required && <span className="ml-0.5 text-red-500">*</span>}
          </span>
          <SearchableCombobox
            value={parts.ward}
            options={wardOptions}
            onChange={handleWardChange}
            onInteract={ensureDatasetLoaded}
            disabled={!parts.province}
            loading={Boolean(parts.province) && loadingDataset && wardOptions.length === 0}
            placeholder={parts.province ? "Chọn Phường / Xã / Đặc khu..." : "Chọn Tỉnh/Thành phố trước"}
            searchPlaceholder="Gõ tên phường, xã (không cần dấu)..."
            emptyText={
              loadError
                ? loadError
                : parts.province
                  ? "Không tìm thấy Phường / Xã phù hợp"
                  : "Chọn Tỉnh/Thành phố trước"
            }
            ariaLabel="Phường / Xã / Đặc khu"
            isDark={isDark}
            accentColor={accentColor}
            invalid={missingWard}
            testId={`${questionId}-ward`}
          />
        </div>
      </div>

      {/* Level 3: Specific street address (auto-focused right after selecting Ward) */}
      <div className="min-w-0 space-y-1">
        <label className="block">
          <span
            className="mb-1 block text-xs font-semibold"
            style={{ color: isDark ? "#cbd5e1" : "#475569" }}
          >
            3. Địa chỉ cụ thể
            {required && <span className="ml-0.5 text-red-500">*</span>}
          </span>
          <input
            ref={streetInputRef}
            type="text"
            data-vn-address-street={questionId}
            value={parts.street}
            onChange={(e) => handleStreetChange(e.target.value)}
            placeholder="Số nhà, tên đường, tòa nhà / thôn / ấp... (không cần nhập lại Phường/Xã, Tỉnh/TP)"
            style={
              missingStreet
                ? { ...inputSurfaceStyle, borderColor: "#ef4444" }
                : inputSurfaceStyle
            }
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-slate-800 placeholder:text-slate-400 transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 sm:text-sm"
          />
        </label>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              setWantDataset(true);
              setRetryTick((t) => t + 1);
            }}
            className="shrink-0 font-bold underline"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Live composed address preview */}
      {fullPreview && (
        <div
          data-vn-address-preview={questionId}
          className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-5"
          style={{
            backgroundColor: isDark ? "rgba(15, 23, 42, 0.65)" : "#f8fafc",
            borderColor: isDark ? "rgba(148, 163, 184, 0.25)" : "#e2e8f0",
            color: isDark ? "#cbd5e1" : "#334155",
          }}
        >
          <MapPin
            size={14}
            className="mt-0.5 shrink-0"
            style={{ color: isDark ? "#38bdf8" : accentColor }}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 break-words">
            <strong style={{ color: isDark ? "#f8fafc" : "#0f172a" }}>Địa chỉ đầy đủ:</strong>{" "}
            {fullPreview}
          </span>
        </div>
      )}
    </div>
  );
}
