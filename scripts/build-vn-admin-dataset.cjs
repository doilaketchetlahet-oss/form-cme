#!/usr/bin/env node
/**
 * Builds the compact, client-side static Nested JSON dataset for Vietnam's
 * 2-tier post-merger administrative divisions (Nghị quyết 202/2025/QH15, effective 01/07/2025):
 *   34 Provinces/Cities -> 3,321 Wards/Communes/Special Zones (no District level).
 *
 * Source: thanglequoc/vietnamese-provinces-database (MIT License, v5.2.0).
 * Output: public/data/vn-admin-2025.json
 *
 * Run: node scripts/build-vn-admin-dataset.cjs
 */

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const SOURCE_URL =
  "https://raw.githubusercontent.com/thanglequoc/vietnamese-provinces-database/master/json/vn_only_simplified_json_generated_data_vn_units_minified.json";
const META_URL =
  "https://raw.githubusercontent.com/thanglequoc/vietnamese-provinces-database/master/json/vn_provinces_metadata.json";
const OUTPUT_PATH = path.resolve(__dirname, "..", "public", "data", "vn-admin-2025.json");

// Pinned top 5 major cities in exact priority order (typically 70-80% of registrants).
const PINNED_CODES = ["79", "01", "48", "31", "92"];

// Search aliases & former merged-province hints so users typing old province names
// or common abbreviations ("hcm", "tphcm", "sai gon", "binh thuan", "long an"...) match instantly.
const PROVINCE_EXTRAS = {
  "79": {
    name: "TP. Hồ Chí Minh",
    mergedFrom: "Gồm TP.HCM, Bình Dương, Bà Rịa - Vũng Tàu cũ",
    aliases: ["hcm", "tphcm", "tp hcm", "sg", "sai gon", "ho chi minh", "binh duong", "ba ria", "vung tau", "brvt"],
  },
  "01": {
    name: "TP. Hà Nội",
    aliases: ["hn", "ha noi", "tphn", "tp hn", "hanoi"],
  },
  "48": {
    name: "TP. Đà Nẵng",
    mergedFrom: "Gồm Đà Nẵng, Quảng Nam cũ",
    aliases: ["dn", "da nang", "tpdn", "quang nam", "tam ky", "hoi an"],
  },
  "31": {
    name: "TP. Hải Phòng",
    mergedFrom: "Gồm Hải Phòng, Hải Dương cũ",
    aliases: ["hp", "hai phong", "tphp", "hai duong"],
  },
  "92": {
    name: "TP. Cần Thơ",
    mergedFrom: "Gồm Cần Thơ, Hậu Giang, Sóc Trăng cũ",
    aliases: ["ct", "can tho", "tpct", "hau giang", "soc trang"],
  },
  "46": {
    name: "TP. Huế",
    aliases: ["hue", "thua thien hue", "tth"],
  },
  "08": {
    mergedFrom: "Gồm Tuyên Quang, Hà Giang cũ",
    aliases: ["ha giang"],
  },
  "15": {
    mergedFrom: "Gồm Lào Cai, Yên Bái cũ",
    aliases: ["yen bai"],
  },
  "19": {
    mergedFrom: "Gồm Thái Nguyên, Bắc Kạn cũ",
    aliases: ["bac kan", "bac can"],
  },
  "25": {
    mergedFrom: "Gồm Phú Thọ, Vĩnh Phúc, Hòa Bình cũ",
    aliases: ["vinh phuc", "hoa binh"],
  },
  "24": {
    mergedFrom: "Gồm Bắc Ninh, Bắc Giang cũ",
    aliases: ["bac giang"],
  },
  "33": {
    mergedFrom: "Gồm Hưng Yên, Thái Bình cũ",
    aliases: ["thai binh"],
  },
  "37": {
    mergedFrom: "Gồm Ninh Bình, Hà Nam, Nam Định cũ",
    aliases: ["ha nam", "nam dinh"],
  },
  "44": {
    mergedFrom: "Gồm Quảng Trị, Quảng Bình cũ",
    aliases: ["quang binh", "dong hoi"],
  },
  "51": {
    mergedFrom: "Gồm Quảng Ngãi, Kon Tum cũ",
    aliases: ["kon tum"],
  },
  "52": {
    mergedFrom: "Gồm Gia Lai, Bình Định cũ",
    aliases: ["binh dinh", "quy nhon", "pleiku"],
  },
  "56": {
    name: "Tỉnh Khánh Hòa",
    mergedFrom: "Gồm Khánh Hòa, Ninh Thuận cũ",
    aliases: ["ninh thuan", "nha trang", "phan rang"],
  },
  "66": {
    mergedFrom: "Gồm Đắk Lắk, Phú Yên cũ",
    aliases: ["phu yen", "tuy hoa", "buon ma thuot", "daklak"],
  },
  "68": {
    mergedFrom: "Gồm Lâm Đồng, Đắk Nông, Bình Thuận cũ",
    aliases: ["dak nong", "binh thuan", "phan thiet", "da lat", "dalat"],
  },
  "75": {
    mergedFrom: "Gồm Đồng Nai, Bình Phước cũ",
    aliases: ["binh phuoc", "bien hoa"],
  },
  "80": {
    mergedFrom: "Gồm Tây Ninh, Long An cũ",
    aliases: ["long an", "tan an"],
  },
  "82": {
    mergedFrom: "Gồm Đồng Tháp, Tiền Giang cũ",
    aliases: ["tien giang", "my tho", "cao lanh"],
  },
  "86": {
    mergedFrom: "Gồm Vĩnh Long, Bến Tre, Trà Vinh cũ",
    aliases: ["ben tre", "tra vinh"],
  },
  "91": {
    mergedFrom: "Gồm An Giang, Kiên Giang cũ",
    aliases: ["kien giang", "rach gia", "phu quoc", "long xuyen"],
  },
  "96": {
    mergedFrom: "Gồm Cà Mau, Bạc Liêu cũ",
    aliases: ["bac lieu"],
  },
  "38": {
    name: "Tỉnh Thanh Hóa",
    aliases: ["thanh hoa"],
  },
};

function normalizeDisplayName(code, fullName) {
  const override = PROVINCE_EXTRAS[code]?.name;
  if (override) return override;
  return String(fullName || "")
    .trim()
    .replace(/^Thành phố\s+/i, "TP. ");
}

function stripPrefixForSort(name) {
  return name.replace(/^(?:TP\.|Thành phố|Tỉnh)\s+/i, "").trim();
}

async function main() {
  const [metaRes, dataRes] = await Promise.all([fetch(META_URL), fetch(SOURCE_URL)]);
  if (!metaRes.ok || !dataRes.ok) {
    throw new Error(`Fetch failed: meta=${metaRes.status}, data=${dataRes.status}`);
  }
  const meta = await metaRes.json();
  const raw = await dataRes.json();

  if (!Array.isArray(raw) || raw.length !== 34) {
    throw new Error(`Expected 34 provinces, got ${Array.isArray(raw) ? raw.length : typeof raw}`);
  }

  const mapped = raw.map((item) => {
    const code = String(item.Code).padStart(2, "0");
    const name = normalizeDisplayName(code, item.FullName);
    const extra = PROVINCE_EXTRAS[code] || {};
    const wards = Array.isArray(item.Wards)
      ? item.Wards.map((w) => String(w.FullName || "").trim())
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b, "vi"))
      : [];
    const pinIndex = PINNED_CODES.indexOf(code);

    return {
      c: code,
      n: name,
      ...(pinIndex >= 0 ? { p: 1 } : {}),
      ...(extra.mergedFrom ? { m: extra.mergedFrom } : {}),
      ...(extra.aliases && extra.aliases.length > 0 ? { a: extra.aliases } : {}),
      w: wards,
    };
  });

  mapped.sort((a, b) => {
    const pa = PINNED_CODES.indexOf(a.c);
    const pb = PINNED_CODES.indexOf(b.c);
    if (pa >= 0 && pb >= 0) return pa - pb;
    if (pa >= 0) return -1;
    if (pb >= 0) return 1;
    return stripPrefixForSort(a.n).localeCompare(stripPrefixForSort(b.n), "vi");
  });

  const payload = {
    v: meta.DatasetVersion || "2025-07-01",
    decree: meta.LatestDecree || "202/2025/QH15",
    provinces: mapped,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  const jsonText = JSON.stringify(payload);
  fs.writeFileSync(OUTPUT_PATH, jsonText, "utf8");

  const gz = zlib.gzipSync(Buffer.from(jsonText, "utf8"), { level: 9 });
  const totalWards = mapped.reduce((sum, p) => sum + p.w.length, 0);

  console.log(`Wrote ${OUTPUT_PATH}`);
  console.log(`Dataset: ${payload.v} (${payload.decree})`);
  console.log(`Provinces: ${mapped.length} | Wards/Communes: ${totalWards}`);
  console.log(`Size: ${(Buffer.byteLength(jsonText) / 1024).toFixed(1)} KB raw | ${(gz.length / 1024).toFixed(1)} KB gzipped`);
  console.log("Top 8 order:", mapped.slice(0, 8).map((p) => `${p.n} (${p.w.length})`).join(" | "));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
