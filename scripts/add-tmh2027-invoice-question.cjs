#!/usr/bin/env node
/**
 * Adds the invoice questions to the TMH 2027 registration form, right below
 * "HÌNH THỨC THAM DỰ & LỆ PHÍ THAM DỰ HỘI NGHỊ":
 *   1. XUẤT HÓA ĐƠN (Không / Có — required). "Có" sends the guest to PayOS (src/lib/tmh2027-invoice.ts).
 *   2-4. Mã số thuế (auto-fills the next two from VietQR), Tên đơn vị, Địa chỉ đơn vị — shown and
 *        required only when "Có" is chosen.
 * (No separate invoice e-mail field: the form picks the guest's e-mail from the first e-mail-looking
 *  answer, so a second e-mail field could receive the check-in QR. Invoices go to the registration e-mail.)
 *
 * Only this one form is touched. Existing questions, answers and payment settings stay as they are;
 * questions below the fee question are moved down to make room.
 *
 * Usage (in the project folder, reads .env.local):
 *   node scripts/add-tmh2027-invoice-question.cjs           # dry-run, shows what would change
 *   node scripts/add-tmh2027-invoice-question.cjs --apply   # writes to Supabase
 */

const fs = require("node:fs");
const path = require("node:path");

const SURVEY_ID = "d247299d-cdd9-4e2e-8de7-66bbcf0dcf29";
const TIER_QUESTION_ID = "e2027a10-4c7e-4b10-9f10-000000000010";
const INVOICE_QUESTION_ID = "e2027a15-4c7e-4b15-9f15-000000000015";
const SHOW_IF_INVOICE = { question_id: INVOICE_QUESTION_ID, operator: "eq", value: 1 };
const NEW_QUESTIONS = [
  {
    id: INVOICE_QUESTION_ID,
    type: "choice",
    text: "XUẤT HÓA ĐƠN",
    options: ["Không xuất hóa đơn", "Có xuất hóa đơn"],
    required: true,
    show_if: null,
  },
  {
    id: "e2027a17-4c7e-4b17-9f17-000000000017",
    type: "text",
    text: "MÃ SỐ THUẾ ĐƠN VỊ",
    options: null,
    required: true,
    show_if: SHOW_IF_INVOICE,
  },
  {
    id: "e2027a16-4c7e-4b16-9f16-000000000016",
    type: "text",
    text: "TÊN ĐƠN VỊ XUẤT HÓA ĐƠN (Công ty / Bệnh viện, ghi đúng theo đăng ký thuế)",
    options: null,
    required: true,
    show_if: SHOW_IF_INVOICE,
  },
  {
    id: "e2027a18-4c7e-4b18-9f18-000000000018",
    type: "text",
    text: "ĐỊA CHỈ ĐƠN VỊ XUẤT HÓA ĐƠN (ghi đúng theo đăng ký thuế)",
    options: null,
    required: true,
    show_if: SHOW_IF_INVOICE,
  },
].map((q) => ({ ...q, allow_multiple: false, is_hall_selector: false }));

const fold = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

function loadEnvLocal() {
  const env = { ...process.env };
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

async function run(supabase, apply, log = console.log) {
  const { data: questions, error } = await supabase
    .from("survey_questions")
    .select("id, position, text")
    .eq("survey_id", SURVEY_ID)
    .order("position", { ascending: true });
  if (error) throw new Error(`Không đọc được câu hỏi của form: ${error.message}`);
  if (!questions || questions.length === 0) throw new Error("Form TMH 2027 không có câu hỏi nào — sai SURVEY_ID?");

  const existing = questions.find((q) => q.id === INVOICE_QUESTION_ID || fold(q.text).includes("xuat hoa don"));
  if (existing) {
    log(`Đã có câu hỏi xuất hóa đơn ("${existing.text}", vị trí ${existing.position}). Không cần làm gì.`);
    return { changed: false };
  }

  const tier = questions.find((q) => q.id === TIER_QUESTION_ID)
    ?? questions.find((q) => fold(q.text).includes("hinh thuc tham du"));
  if (!tier) throw new Error("Không tìm thấy câu hỏi 'HÌNH THỨC THAM DỰ & LỆ PHÍ' trong form.");

  const newPosition = Number(tier.position) + 1;
  const count = NEW_QUESTIONS.length;
  const toShift = questions
    .filter((q) => Number(q.position) >= newPosition)
    .sort((a, b) => Number(b.position) - Number(a.position)); // bottom-up so positions never collide

  log(`Form TMH 2027: ${questions.length} câu hỏi. Câu lệ phí ở vị trí ${tier.position}.`);
  log(`Sẽ thêm ${count} câu từ vị trí ${newPosition}:`);
  NEW_QUESTIONS.forEach((q, i) => log(`  + ${newPosition + i}  ${q.text}${q.show_if ? "   (chỉ hiện khi chọn Có)" : ""}`));
  log(`Dời ${toShift.length} câu bên dưới xuống ${count} bậc:`);
  for (const q of [...toShift].reverse()) log(`  ${q.position} → ${Number(q.position) + count}  ${String(q.text).slice(0, 70)}`);

  if (!apply) {
    log("\nDry-run: chưa ghi gì. Chạy lại với --apply để áp dụng.");
    return { changed: false, newPosition, shifted: toShift.length };
  }

  for (const q of toShift) {
    const { error: upErr } = await supabase
      .from("survey_questions")
      .update({ position: Number(q.position) + count })
      .eq("id", q.id)
      .eq("survey_id", SURVEY_ID);
    if (upErr) throw new Error(`Không dời được câu "${q.text}": ${upErr.message}`);
  }
  const { error: insErr } = await supabase
    .from("survey_questions")
    .insert(NEW_QUESTIONS.map((q, i) => ({ ...q, survey_id: SURVEY_ID, position: newPosition + i })));
  if (insErr) throw new Error(`Không thêm được câu hỏi xuất hóa đơn: ${insErr.message}`);

  log(`\nĐã thêm ${count} câu hỏi xuất hóa đơn vào form TMH 2027.`);
  return { changed: true, newPosition, shifted: toShift.length };
}

async function main() {
  const apply = process.argv.includes("--apply");
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env.local");
    process.exit(1);
  }
  const { createClient } = require("@supabase/supabase-js");
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  await run(supabase, apply);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}

module.exports = { run, SURVEY_ID, INVOICE_QUESTION_ID };
