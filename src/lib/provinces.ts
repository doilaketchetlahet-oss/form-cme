/**
 * Vietnam 34 Provinces/Cities & 3,321 Wards/Communes/Special Zones (Post-Merger 01/07/2025,
 * Nghị quyết 202/2025/QH15 & 388/NQ-UBTVQH16 — 2-tier local administration without Districts).
 *
 * Full nested dataset lives at `/data/vn-admin-2025.json` (~16.4 KB gzipped) and is lazy-loaded
 * once on client interaction, then filtered purely in RAM at 0ms with zero third-party API calls.
 */

export interface VnAdminProvince {
  /** Official 2-digit province code (e.g. "79") */
  c: string;
  /** Display name (e.g. "TP. Hồ Chí Minh") */
  n: string;
  /** 1 for pinned top-5 major cities */
  p?: 1;
  /** Merged former-provinces hint shown beneath the option */
  m?: string;
  /** Diacritic-free abbreviations & former province names for instant search */
  a?: string[];
  /** Sorted list of subordinate Wards / Communes / Special Zones */
  w: string[];
}

export interface VnAdminDataset {
  v: string;
  decree: string;
  provinces: VnAdminProvince[];
}

export interface VnAddressParts {
  province: string;
  ward: string;
  street: string;
}

export interface VnProvinceOptionMeta {
  code: string;
  name: string;
  pinned?: boolean;
  mergedFrom?: string;
  aliases?: string[];
}

/**
 * Official 34 merged provinces/cities (top 5 major cities pinned first, remaining 29 sorted A–Z).
 */
export const VIETNAM_PROVINCE_LIST: readonly VnProvinceOptionMeta[] = [
  {
    code: "79",
    name: "TP. Hồ Chí Minh",
    pinned: true,
    mergedFrom: "Gồm TP.HCM, Bình Dương, Bà Rịa - Vũng Tàu cũ",
    aliases: ["hcm", "tphcm", "tp hcm", "sg", "sai gon", "ho chi minh", "binh duong", "ba ria", "vung tau", "brvt"],
  },
  {
    code: "01",
    name: "TP. Hà Nội",
    pinned: true,
    aliases: ["hn", "ha noi", "tphn", "tp hn", "hanoi"],
  },
  {
    code: "48",
    name: "TP. Đà Nẵng",
    pinned: true,
    mergedFrom: "Gồm Đà Nẵng, Quảng Nam cũ",
    aliases: ["dn", "da nang", "tpdn", "quang nam", "tam ky", "hoi an"],
  },
  {
    code: "31",
    name: "TP. Hải Phòng",
    pinned: true,
    mergedFrom: "Gồm Hải Phòng, Hải Dương cũ",
    aliases: ["hp", "hai phong", "tphp", "hai duong"],
  },
  {
    code: "92",
    name: "TP. Cần Thơ",
    pinned: true,
    mergedFrom: "Gồm Cần Thơ, Hậu Giang, Sóc Trăng cũ",
    aliases: ["ct", "can tho", "tpct", "hau giang", "soc trang"],
  },
  { code: "91", name: "Tỉnh An Giang", mergedFrom: "Gồm An Giang, Kiên Giang cũ", aliases: ["kien giang", "rach gia", "phu quoc", "long xuyen"] },
  { code: "24", name: "TP. Bắc Ninh", mergedFrom: "Gồm Bắc Ninh, Bắc Giang cũ", aliases: ["bac giang"] },
  { code: "96", name: "Tỉnh Cà Mau", mergedFrom: "Gồm Cà Mau, Bạc Liêu cũ", aliases: ["bac lieu"] },
  { code: "04", name: "Tỉnh Cao Bằng" },
  { code: "66", name: "Tỉnh Đắk Lắk", mergedFrom: "Gồm Đắk Lắk, Phú Yên cũ", aliases: ["phu yen", "tuy hoa", "buon ma thuot", "daklak"] },
  { code: "11", name: "Tỉnh Điện Biên" },
  { code: "75", name: "TP. Đồng Nai", mergedFrom: "Gồm Đồng Nai, Bình Phước cũ", aliases: ["binh phuoc", "bien hoa"] },
  { code: "82", name: "Tỉnh Đồng Tháp", mergedFrom: "Gồm Đồng Tháp, Tiền Giang cũ", aliases: ["tien giang", "my tho", "cao lanh"] },
  { code: "52", name: "Tỉnh Gia Lai", mergedFrom: "Gồm Gia Lai, Bình Định cũ", aliases: ["binh dinh", "quy nhon", "pleiku"] },
  { code: "42", name: "Tỉnh Hà Tĩnh" },
  { code: "46", name: "TP. Huế", aliases: ["hue", "thua thien hue", "tth"] },
  { code: "33", name: "Tỉnh Hưng Yên", mergedFrom: "Gồm Hưng Yên, Thái Bình cũ", aliases: ["thai binh"] },
  { code: "56", name: "Tỉnh Khánh Hòa", mergedFrom: "Gồm Khánh Hòa, Ninh Thuận cũ", aliases: ["ninh thuan", "nha trang", "phan rang"] },
  { code: "12", name: "Tỉnh Lai Châu" },
  { code: "20", name: "Tỉnh Lạng Sơn" },
  { code: "15", name: "Tỉnh Lào Cai", mergedFrom: "Gồm Lào Cai, Yên Bái cũ", aliases: ["yen bai"] },
  { code: "68", name: "Tỉnh Lâm Đồng", mergedFrom: "Gồm Lâm Đồng, Đắk Nông, Bình Thuận cũ", aliases: ["dak nong", "binh thuan", "phan thiet", "da lat", "dalat"] },
  { code: "40", name: "Tỉnh Nghệ An" },
  { code: "37", name: "Tỉnh Ninh Bình", mergedFrom: "Gồm Ninh Bình, Hà Nam, Nam Định cũ", aliases: ["ha nam", "nam dinh"] },
  { code: "25", name: "Tỉnh Phú Thọ", mergedFrom: "Gồm Phú Thọ, Vĩnh Phúc, Hòa Bình cũ", aliases: ["vinh phuc", "hoa binh"] },
  { code: "51", name: "Tỉnh Quảng Ngãi", mergedFrom: "Gồm Quảng Ngãi, Kon Tum cũ", aliases: ["kon tum"] },
  { code: "22", name: "TP. Quảng Ninh" },
  { code: "44", name: "Tỉnh Quảng Trị", mergedFrom: "Gồm Quảng Trị, Quảng Bình cũ", aliases: ["quang binh", "dong hoi"] },
  { code: "14", name: "Tỉnh Sơn La" },
  { code: "80", name: "Tỉnh Tây Ninh", mergedFrom: "Gồm Tây Ninh, Long An cũ", aliases: ["long an", "tan an"] },
  { code: "19", name: "Tỉnh Thái Nguyên", mergedFrom: "Gồm Thái Nguyên, Bắc Kạn cũ", aliases: ["bac kan", "bac can"] },
  { code: "38", name: "Tỉnh Thanh Hóa", aliases: ["thanh hoa"] },
  { code: "08", name: "Tỉnh Tuyên Quang", mergedFrom: "Gồm Tuyên Quang, Hà Giang cũ", aliases: ["ha giang"] },
  { code: "86", name: "Tỉnh Vĩnh Long", mergedFrom: "Gồm Vĩnh Long, Bến Tre, Trà Vinh cũ", aliases: ["ben tre", "tra vinh"] },
];

export const VIETNAM_PROVINCES: string[] = VIETNAM_PROVINCE_LIST.map((p) => p.name);

export function normalizeVnSearch(input: string): string {
  return String(input ?? "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.,\-_/()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Diacritic-insensitive token matching with abbreviation & former-province alias support.
 * Example: "hcm", "tphcm", "sai gon", "binh duong" all match "TP. Hồ Chí Minh".
 */
export function matchesVnSearch(
  label: string,
  rawQuery: string,
  aliases?: string[],
  hint?: string,
): boolean {
  const query = normalizeVnSearch(rawQuery);
  if (!query) return true;

  const haystackParts = [normalizeVnSearch(label)];
  if (aliases && aliases.length > 0) {
    for (const alias of aliases) {
      haystackParts.push(normalizeVnSearch(alias));
    }
  }
  if (hint) {
    haystackParts.push(normalizeVnSearch(hint));
  }
  const haystack = haystackParts.join(" ");
  const compactHaystack = haystack.replace(/\s+/g, "");

  // Direct substring match (including space-free abbreviations like "tphcm", "daklak")
  const compactQuery = query.replace(/\s+/g, "");
  if (haystack.includes(query) || (compactQuery.length >= 2 && compactHaystack.includes(compactQuery))) {
    return true;
  }

  // Multi-token match: every token in query appears in haystack
  const tokens = query.split(" ").filter(Boolean);
  return tokens.length > 0 && tokens.every((tok) => haystack.includes(tok));
}

export function formatVnAddress(parts: VnAddressParts): string {
  const street = parts.street.trim();
  const ward = parts.ward.trim();
  const province = parts.province.trim();
  return [street, ward, province].filter(Boolean).join(", ");
}

export function isVnAddressComplete(parts: VnAddressParts): boolean {
  return Boolean(parts.province.trim() && parts.ward.trim() && parts.street.trim());
}

/**
 * Parses a saved full address string ("123 Lê Lợi, Phường Bến Thành, TP. Hồ Chí Minh")
 * back into structured { province, ward, street } against the 34-province dataset.
 */
export function parseVnAddress(
  value: string | null | undefined,
  provinces?: readonly VnAdminProvince[] | null,
): VnAddressParts {
  const raw = String(value ?? "").trim();
  if (!raw) return { province: "", ward: "", street: "" };

  const segments = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length === 0) return { province: "", ward: "", street: "" };

  const provincePool: Array<{ n: string; w: string[] }> =
    provinces && provinces.length > 0
      ? provinces.map((p) => ({ n: p.n, w: p.w }))
      : VIETNAM_PROVINCE_LIST.map((p) => ({ n: p.name, w: [] }));

  const lastNorm = normalizeVnSearch(segments[segments.length - 1]);
  const matchedProvince = provincePool.find((p) => {
    const pNorm = normalizeVnSearch(p.n);
    const bareNorm = pNorm.replace(/^(?:tp|thanh pho|tinh)\s+/, "");
    return pNorm === lastNorm || bareNorm === lastNorm;
  });

  if (!matchedProvince) {
    return { province: "", ward: "", street: raw };
  }

  const remaining = segments.slice(0, -1);
  if (remaining.length === 0) {
    return { province: matchedProvince.n, ward: "", street: "" };
  }

  const candidateWard = remaining[remaining.length - 1];
  const candidateWardNorm = normalizeVnSearch(candidateWard);

  let matchedWard = "";
  if (matchedProvince.w.length > 0) {
    matchedWard =
      matchedProvince.w.find((w) => normalizeVnSearch(w) === candidateWardNorm) ?? "";
  } else if (/^(?:phuong|xa|dac khu|thi tran)\s+/i.test(candidateWardNorm)) {
    matchedWard = candidateWard;
  }

  if (matchedWard) {
    return {
      province: matchedProvince.n,
      ward: matchedWard,
      street: remaining.slice(0, -1).join(", "),
    };
  }

  return {
    province: matchedProvince.n,
    ward: "",
    street: remaining.join(", "),
  };
}

let cachedDataset: VnAdminDataset | null = null;
let inflightPromise: Promise<VnAdminDataset> | null = null;

/**
 * Lazy-loads the static Nested JSON dataset from `/data/vn-admin-2025.json` once
 * and caches it in client RAM for instant 0ms province/ward filtering.
 */
export function loadVnAdminDataset(): Promise<VnAdminDataset> {
  if (cachedDataset) return Promise.resolve(cachedDataset);
  if (inflightPromise) return inflightPromise;

  inflightPromise = fetch("/data/vn-admin-2025.json", { cache: "force-cache" })
    .then(async (res) => {
      if (!res.ok) throw new Error(`Không tải được dữ liệu địa giới hành chính (${res.status})`);
      const json = (await res.json()) as VnAdminDataset;
      if (!json || !Array.isArray(json.provinces) || json.provinces.length === 0) {
        throw new Error("Dữ liệu địa giới hành chính không hợp lệ");
      }
      cachedDataset = json;
      return json;
    })
    .catch((err) => {
      inflightPromise = null;
      throw err;
    });

  return inflightPromise;
}
