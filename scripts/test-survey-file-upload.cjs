// Unit tests for registration form file upload helpers (Image + PDF).
// Run: node --test scripts/test-survey-file-upload.cjs

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function loadTs(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullPath,
  });
  const mod = new Module(fullPath);
  mod.filename = fullPath;
  mod.paths = Module._nodeModulePaths(path.dirname(fullPath));
  mod._compile(outputText, fullPath);
  return mod.exports;
}

const upload = loadTs("src/lib/survey-file-upload.ts");

test("classifySurveyUploadFile accepts images and PDFs up to 10MB", () => {
  assert.deepEqual(
    upload.classifySurveyUploadFile({ name: "cchn.pdf", type: "application/pdf", size: 512_000 }),
    { kind: "pdf" },
  );
  // Empty MIME fallback on Windows/mobile browsers
  assert.deepEqual(
    upload.classifySurveyUploadFile({ name: "BANG_TOT_NGHIEP.PDF", type: "", size: 120_000 }),
    { kind: "pdf" },
  );
  assert.deepEqual(
    upload.classifySurveyUploadFile({ name: "photo.jpg", type: "image/jpeg", size: 2_000_000 }),
    { kind: "image" },
  );
  assert.deepEqual(
    upload.classifySurveyUploadFile({ name: "IMG_001.HEIC", type: "", size: 1_500_000 }),
    { kind: "image" },
  );
});

test("classifySurveyUploadFile rejects unsupported types and oversized files", () => {
  const badType = upload.classifySurveyUploadFile({
    name: "notes.docx",
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    size: 50_000,
  });
  assert.equal(badType.kind, null);
  assert.match(badType.error, /PDF/i);

  const tooBig = upload.classifySurveyUploadFile({
    name: "huge.pdf",
    type: "application/pdf",
    size: 10 * 1024 * 1024 + 1,
  });
  assert.equal(tooBig.kind, null);
  assert.match(tooBig.error, /10MB/);
});

test("hasPdfHeaderSignature verifies %PDF- header and rejects fake PDFs", () => {
  const validPdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
  assert.equal(upload.hasPdfHeaderSignature(validPdf), true);

  const validWithBom = new Uint8Array([0xef, 0xbb, 0xbf, ...validPdf]);
  assert.equal(upload.hasPdfHeaderSignature(validWithBom), true);

  const fakePdf = new TextEncoder().encode("<html><body>Not a PDF</body></html>");
  assert.equal(upload.hasPdfHeaderSignature(fakePdf), false);
  assert.equal(upload.hasPdfHeaderSignature(new Uint8Array([0x25, 0x50])), false);
});

test("buildSurveyUploadPath generates safe ASCII storage paths for Vietnamese PDF names", () => {
  const pdfPath = upload.buildSurveyUploadPath("s1", "q9", "pdf", {
    originalName: "Chứng chỉ hành nghề - Đỗ Minh Quân.pdf",
    now: 1797470000000,
    rand: "abc12",
  });
  assert.equal(pdfPath, "s1/q9/1797470000000-abc12-chung-chi-hanh-nghe-do-minh-quan.pdf");

  const imgPath = upload.buildSurveyUploadPath("s1", "q9", "image", {
    ext: "jpg",
    now: 1797470000000,
    rand: "xyz99",
  });
  assert.equal(imgPath, "s1/q9/1797470000000-xyz99.jpg");
});

test("isPdfUploadUrl and getUploadDisplayName parse public storage URLs", () => {
  const pdfUrl =
    "https://obckjffquzziqzrdmufk.supabase.co/storage/v1/object/public/survey-uploads/s1/q9/1797470000000-abc12-chung-chi-hanh-nghe.pdf?download=1";
  const imgUrl =
    "https://obckjffquzziqzrdmufk.supabase.co/storage/v1/object/public/survey-uploads/s1/q9/1797470000000-xyz99.jpg";

  assert.equal(upload.isPdfUploadUrl(pdfUrl), true);
  assert.equal(upload.isPdfUploadUrl(imgUrl), false);
  assert.equal(upload.isPdfUploadUrl(""), false);
  assert.equal(upload.getUploadDisplayName(pdfUrl), "chung-chi-hanh-nghe.pdf");
});

test("resolveImageUploadMeta maps supported browser image types and blocks HEIC fallback", () => {
  assert.deepEqual(upload.resolveImageUploadMeta("image/jpeg"), { contentType: "image/jpeg", ext: "jpg" });
  assert.deepEqual(upload.resolveImageUploadMeta("image/png"), { contentType: "image/png", ext: "png" });
  assert.equal(upload.resolveImageUploadMeta("image/heic"), null);
});
