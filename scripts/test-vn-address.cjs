// Unit tests for Vietnam 2025 Post-Merger 2-tier Address dataset & helpers
// (34 Provinces/Cities -> 3,321 Wards/Communes/Special Zones, Nghị quyết 202/2025/QH15).
//
// Run: node --test scripts/test-vn-address.cjs

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function loadTs(relPath) {
  const full = path.join(ROOT, relPath);
  const source = fs.readFileSync(full, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: full,
  });
  const mod = { exports: {} };
  const fn = new Function("exports", "require", "module", "__filename", "__dirname", outputText);
  fn(mod.exports, Module.createRequire(full), mod, full, path.dirname(full));
  return mod.exports;
}

test("public/data/vn-admin-2025.json: exact 34 merged provinces, 3,321 wards, top-5 pinned order", () => {
  const jsonPath = path.join(ROOT, "public", "data", "vn-admin-2025.json");
  assert.ok(fs.existsSync(jsonPath), "Static nested JSON dataset must exist");

  const dataset = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  assert.equal(dataset.provinces.length, 34);

  const totalWards = dataset.provinces.reduce((sum, p) => sum + (p.w?.length ?? 0), 0);
  assert.equal(totalWards, 3321);

  // Top 5 pinned cities in exact order
  assert.deepEqual(
    dataset.provinces.slice(0, 5).map((p) => p.n),
    ["TP. Hồ Chí Minh", "TP. Hà Nội", "TP. Đà Nẵng", "TP. Hải Phòng", "TP. Cần Thơ"],
  );
  assert.ok(dataset.provinces.slice(0, 5).every((p) => p.p === 1));
  assert.ok(dataset.provinces.slice(5).every((p) => !p.p));

  // Every province must have non-empty wards
  for (const p of dataset.provinces) {
    assert.ok(p.c && p.n, "Province must have code and name");
    assert.ok(Array.isArray(p.w) && p.w.length > 0, `${p.n} must have wards`);
  }

  // Matches VIETNAM_PROVINCE_LIST in src/lib/provinces.ts
  const provincesMod = loadTs("src/lib/provinces.ts");
  assert.equal(provincesMod.VIETNAM_PROVINCE_LIST.length, 34);
  assert.deepEqual(
    provincesMod.VIETNAM_PROVINCES,
    dataset.provinces.map((p) => p.n),
  );
});

test("provinces.ts: diacritic-insensitive search, abbreviations, former merged provinces, and format/parse round-trip", () => {
  const provincesMod = loadTs("src/lib/provinces.ts");
  const dataset = JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "data", "vn-admin-2025.json"), "utf8"),
  );

  const findProvinces = (q) =>
    dataset.provinces
      .filter((p) => provincesMod.matchesVnSearch(p.n, q, p.a, p.m))
      .map((p) => p.n);

  // Abbreviations & nicknames
  assert.ok(findProvinces("hcm").includes("TP. Hồ Chí Minh"));
  assert.ok(findProvinces("tphcm").includes("TP. Hồ Chí Minh"));
  assert.ok(findProvinces("sai gon").includes("TP. Hồ Chí Minh"));
  assert.ok(findProvinces("hn").includes("TP. Hà Nội"));
  assert.ok(findProvinces("da nang").includes("TP. Đà Nẵng"));

  // Former merged province names map to new merged province
  assert.ok(findProvinces("binh duong").includes("TP. Hồ Chí Minh"));
  assert.ok(findProvinces("vung tau").includes("TP. Hồ Chí Minh"));
  assert.ok(findProvinces("binh thuan").includes("Tỉnh Lâm Đồng"));
  assert.ok(findProvinces("phan thiet").includes("Tỉnh Lâm Đồng"));
  assert.ok(findProvinces("long an").includes("Tỉnh Tây Ninh"));
  assert.ok(findProvinces("quang nam").includes("TP. Đà Nẵng"));
  assert.ok(findProvinces("soc trang").includes("TP. Cần Thơ"));
  assert.ok(findProvinces("hai duong").includes("TP. Hải Phòng"));

  // Ward search without diacritics (in-RAM 0ms filtering)
  const hcm = dataset.provinces.find((p) => p.c === "79");
  const hcmBenThanh = hcm.w.filter((w) => provincesMod.matchesVnSearch(w, "ben thanh"));
  assert.ok(hcmBenThanh.some((w) => /Bến Thành/i.test(w)), "Should find Phường Bến Thành");

  const lamDong = dataset.provinces.find((p) => p.c === "68");
  const phanThietWards = lamDong.w.filter((w) => provincesMod.matchesVnSearch(w, "phan thiet"));
  assert.ok(phanThietWards.length > 0, "Should find Phan Thiết ward inside merged Lâm Đồng");

  // Format + parse round-trip & completeness
  const parts = {
    province: "TP. Hồ Chí Minh",
    ward: hcmBenThanh[0],
    street: "123 Lê Lợi",
  };
  assert.equal(provincesMod.isVnAddressComplete(parts), true);
  assert.equal(provincesMod.isVnAddressComplete({ ...parts, ward: "" }), false);
  assert.equal(provincesMod.isVnAddressComplete({ ...parts, street: "   " }), false);

  const formatted = provincesMod.formatVnAddress(parts);
  assert.equal(formatted, `123 Lê Lợi, ${hcmBenThanh[0]}, TP. Hồ Chí Minh`);

  const parsed = provincesMod.parseVnAddress(formatted, dataset.provinces);
  assert.deepEqual(parsed, parts);
});
