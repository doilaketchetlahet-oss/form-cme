// Unit tests for strict email validation and hybrid Vietnamese date parsing/masking/validation.
// Run: node --test scripts/test-field-validation.cjs

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function createTsLoader() {
  const cache = new Map();

  function resolveFile(basePath) {
    const candidates = [
      basePath,
      `${basePath}.ts`,
      `${basePath}.tsx`,
      path.join(basePath, "index.ts"),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    return null;
  }

  function load(relOrAbs) {
    const resolved = resolveFile(path.isAbsolute(relOrAbs) ? relOrAbs : path.join(ROOT, relOrAbs));
    if (!resolved) throw new Error(`Cannot resolve ${relOrAbs}`);
    if (cache.has(resolved)) return cache.get(resolved).exports;
    const source = fs.readFileSync(resolved, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: resolved,
    });
    const mod = { exports: {} };
    cache.set(resolved, mod);
    const localRequire = (spec) => {
      if (spec.startsWith("@/")) return load(path.join(ROOT, "src", spec.slice(2)));
      if (spec.startsWith("./") || spec.startsWith("../")) {
        return load(path.resolve(path.dirname(resolved), spec));
      }
      return Module.createRequire(resolved)(spec);
    };
    new Function("exports", "require", "module", "__filename", "__dirname", outputText)(
      mod.exports,
      localRequire,
      mod,
      resolved,
      path.dirname(resolved),
    );
    return mod.exports;
  }

  return { load };
}

test("email field detection and strict email validation", () => {
  const { load } = createTsLoader();
  const v = load("src/lib/field-validation.ts");

  // Detection
  assert.equal(v.isEmailFieldQuestion({ type: "text", text: "EMAIL" }), true);
  assert.equal(v.isEmailFieldQuestion({ type: "text", text: "Địa chỉ email" }), true);
  assert.equal(v.isEmailFieldQuestion({ type: "text", text: "Thư điện tử" }), true);
  assert.equal(v.isEmailFieldQuestion({ type: "text", text: "ĐỊA CHỈ NHẬN THƯ" }), false);
  assert.equal(v.isEmailFieldQuestion({ type: "text", text: "HỌ TÊN (CHỮ IN HOA)" }), false);
  assert.equal(v.isEmailFieldQuestion({ type: "choice", text: "Email" }), false);

  // Valid emails
  for (const ok of [
    "bacsi@gmail.com",
    "nguyen.van-a+cme@bv-tphcm.org.vn",
    "  USER@Example.EDU.VN  ",
  ]) {
    assert.equal(v.isValidEmailAddress(ok), true, `Expected valid: ${ok}`);
    assert.equal(v.validateEmailField(ok, true), null);
  }

  // Invalid emails
  for (const bad of [
    "abc",
    "abc@",
    "@gmail.com",
    "abc@gmail",
    "abc@gmail.c",
    "abc@gmail.123",
    "a..b@gmail.com",
    ".abc@gmail.com",
    "abc.@gmail.com",
    "abc@b..com",
    "abc def@gmail.com",
    "abc@@gmail.com",
  ]) {
    assert.equal(v.isValidEmailAddress(bad), false, `Expected invalid: ${bad}`);
    assert.ok(v.validateEmailField(bad, true), `Expected error message for: ${bad}`);
    assert.ok(v.validateEmailField(bad, false), `Optional non-empty invalid should still error: ${bad}`);
  }

  // Empty handling
  assert.ok(v.validateEmailField("", true));
  assert.equal(v.validateEmailField("", false), null);
});

test("date field detection, Vietnamese parsing, masking, leap years, and birth-date bounds", () => {
  const { load } = createTsLoader();
  const v = load("src/lib/field-validation.ts");

  // Detection
  assert.equal(v.isDateFieldQuestion({ type: "text", text: "NGÀY/THÁNG/NĂM SINH" }), true);
  assert.equal(v.isBirthDateQuestion({ type: "text", text: "NGÀY/THÁNG/NĂM SINH" }), true);
  assert.equal(v.isDateFieldQuestion({ type: "text", text: "Ngày sinh" }), true);
  assert.equal(v.isDateFieldQuestion({ type: "text", text: "Date of birth" }), true);
  assert.equal(v.isDateFieldQuestion({ type: "date", text: "Ngày dự kiến tham dự" }), true);
  assert.equal(v.isBirthDateQuestion({ type: "date", text: "Ngày dự kiến tham dự" }), false);

  // Non-matches
  assert.equal(v.isDateFieldQuestion({ type: "text", text: "NĂM SINH" }), false);
  assert.equal(v.isDateFieldQuestion({ type: "text", text: "THÁNG SINH" }), false);
  assert.equal(v.isDateFieldQuestion({ type: "text", text: "Nơi sinh" }), false);
  assert.equal(v.isDateFieldQuestion({ type: "text", text: "Số và ngày cấp CCCD" }), false);
  assert.equal(v.isDateFieldQuestion({ type: "text", text: "CƠ QUAN CÔNG TÁC" }), false);

  // Parsing & formatting
  assert.deepEqual(v.parseDateInput("15/08/1985"), { year: 1985, month: 8, day: 15 });
  assert.deepEqual(v.parseDateInput("5/8/1985"), { year: 1985, month: 8, day: 5 });
  assert.deepEqual(v.parseDateInput("1985-08-15"), { year: 1985, month: 8, day: 15 });
  assert.deepEqual(v.parseDateInput("29/02/2000"), { year: 2000, month: 2, day: 29 }); // leap year
  assert.equal(v.parseDateInput("29/02/2023"), null); // non-leap year
  assert.equal(v.parseDateInput("31/04/1990"), null); // April has 30 days
  assert.equal(v.parseDateInput("32/01/1990"), null);
  assert.equal(v.parseDateInput("15/13/1990"), null);
  assert.equal(v.formatDateVn({ year: 1985, month: 8, day: 5 }), "05/08/1985");
  assert.equal(v.formatDateIso({ year: 1985, month: 8, day: 5 }), "1985-08-05");

  // Auto-masking
  assert.equal(v.autoMaskVnDateInput("15", "1"), "15/");
  assert.equal(v.autoMaskVnDateInput("15", "15/"), "15"); // Backspace across slash works!
  assert.equal(v.autoMaskVnDateInput("15081985", ""), "15/08/1985");
  assert.equal(v.autoMaskVnDateInput("1985-08-15", ""), "15/08/1985");
  assert.equal(v.autoMaskVnDateInput("15/08", "15/0"), "15/08/");

  // Bounds & future birth date check
  const fixedToday = new Date(2026, 11, 14); // 14/12/2026
  assert.equal(
    v.validateDateField("15/08/1985", { required: true, disallowFuture: true, today: fixedToday }),
    null,
  );
  assert.ok(
    v.validateDateField("20/12/2026", { required: true, disallowFuture: true, today: fixedToday }),
    "Future birth date must be rejected",
  );
  assert.equal(
    v.validateDateField("20/12/2026", { required: true, disallowFuture: false, today: fixedToday }),
    null,
    "Non-birth date allows future dates",
  );
  assert.ok(
    v.validateDateField("15/08/1850", { required: true, disallowFuture: true, today: fixedToday }),
    "Year < 1900 must be rejected",
  );
  assert.ok(v.validateDateField("15/08", { required: true, today: fixedToday }));
  assert.equal(v.validateDateField("", { required: false, today: fixedToday }), null);
});

test("uppercase text field detection and Vietnamese uppercase normalization", () => {
  const { load } = createTsLoader();
  const v = load("src/lib/field-validation.ts");

  assert.equal(v.isUppercaseTextFieldQuestion({ type: "text", text: "HỌ TÊN (CHỮ IN HOA)" }), true);
  assert.equal(v.isUppercaseTextFieldQuestion({ type: "text", text: "Họ và tên (viết hoa)" }), true);
  assert.equal(v.isUppercaseTextFieldQuestion({ type: "text", text: "Full Name (UPPERCASE)" }), true);
  assert.equal(v.isUppercaseTextFieldQuestion({ type: "text", text: "EMAIL (CHỮ IN HOA)" }), false);
  assert.equal(v.isUppercaseTextFieldQuestion({ type: "text", text: "CƠ QUAN CÔNG TÁC" }), false);
  assert.equal(v.isUppercaseTextFieldQuestion({ type: "choice", text: "HỌ TÊN (CHỮ IN HOA)" }), false);

  assert.equal(v.normalizeUppercaseVietnamese("Pham hai bien"), "PHAM HAI BIEN");
  assert.equal(v.normalizeUppercaseVietnamese("Phạm Hải Biên"), "PHẠM HẢI BIÊN");
  assert.equal(v.normalizeUppercaseVietnamese("nguyễn đặng thị ưỡn"), "NGUYỄN ĐẶNG THỊ ƯỠN");

  const normalized = v.applyUppercaseAnswersNormalization(
    { q1: "Phạm Hải Biên", q2: "bacsi@gmail.com", q3: "Bệnh viện TMH" },
    [
      { id: "q1", type: "text", text: "HỌ TÊN (CHỮ IN HOA)" },
      { id: "q2", type: "text", text: "EMAIL" },
      { id: "q3", type: "text", text: "CƠ QUAN CÔNG TÁC" },
    ],
  );
  assert.deepEqual(normalized, {
    q1: "PHẠM HẢI BIÊN",
    q2: "bacsi@gmail.com",
    q3: "Bệnh viện TMH",
  });
});
