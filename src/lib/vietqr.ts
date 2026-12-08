// Pure local EMVCo Merchant-Presented + NAPAS247 VietQR payload generator.
// Zero third-party network/API dependency; works identically on client and server.

export interface VietnamBank {
  /** 6-digit NAPAS bank BIN */
  bin: string;
  /** Short bank code */
  code: string;
  /** Short popular display name */
  shortName: string;
  /** Full Vietnamese bank name */
  name: string;
}

export const VIETNAM_BANKS: readonly VietnamBank[] = [
  { bin: "970415", code: "ICB", shortName: "VietinBank", name: "Ngân hàng TMCP Công thương Việt Nam (VietinBank)" },
  { bin: "970436", code: "VCB", shortName: "Vietcombank", name: "Ngân hàng TMCP Ngoại thương Việt Nam (Vietcombank)" },
  { bin: "970418", code: "BIDV", shortName: "BIDV", name: "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam (BIDV)" },
  { bin: "970405", code: "VBA", shortName: "Agribank", name: "Ngân hàng Nông nghiệp và Phát triển Nông thôn (Agribank)" },
  { bin: "970407", code: "TCB", shortName: "Techcombank", name: "Ngân hàng TMCP Kỹ thương Việt Nam (Techcombank)" },
  { bin: "970422", code: "MB", shortName: "MB Bank", name: "Ngân hàng TMCP Quân đội (MB Bank)" },
  { bin: "970416", code: "ACB", shortName: "ACB", name: "Ngân hàng TMCP Á Châu (ACB)" },
  { bin: "970432", code: "VPB", shortName: "VPBank", name: "Ngân hàng TMCP Việt Nam Thịnh Vượng (VPBank)" },
  { bin: "970403", code: "STB", shortName: "Sacombank", name: "Ngân hàng TMCP Sài Gòn Thương Tín (Sacombank)" },
  { bin: "970423", code: "TPB", shortName: "TPBank", name: "Ngân hàng TMCP Tiên Phong (TPBank)" },
  { bin: "970437", code: "HDB", shortName: "HDBank", name: "Ngân hàng TMCP Phát triển TP.HCM (HDBank)" },
  { bin: "970441", code: "VIB", shortName: "VIB", name: "Ngân hàng TMCP Quốc tế Việt Nam (VIB)" },
  { bin: "970443", code: "SHB", shortName: "SHB", name: "Ngân hàng TMCP Sài Gòn - Hà Nội (SHB)" },
  { bin: "970426", code: "MSB", shortName: "MSB", name: "Ngân hàng TMCP Hàng Hải Việt Nam (MSB)" },
  { bin: "970448", code: "OCB", shortName: "OCB", name: "Ngân hàng TMCP Phương Đông (OCB)" },
  { bin: "970431", code: "EIB", shortName: "Eximbank", name: "Ngân hàng TMCP Xuất Nhập khẩu Việt Nam (Eximbank)" },
  { bin: "970449", code: "LPB", shortName: "LPBank", name: "Ngân hàng TMCP Lộc Phát Việt Nam (LPBank)" },
  { bin: "970440", code: "SEAB", shortName: "SeABank", name: "Ngân hàng TMCP Đông Nam Á (SeABank)" },
  { bin: "970428", code: "NAB", shortName: "Nam A Bank", name: "Ngân hàng TMCP Nam Á (Nam A Bank)" },
  { bin: "970454", code: "VCCB", shortName: "BVBank", name: "Ngân hàng TMCP Bản Việt (BVBank)" },
  { bin: "970409", code: "BAB", shortName: "Bac A Bank", name: "Ngân hàng TMCP Bắc Á (Bac A Bank)" },
  { bin: "970425", code: "ABB", shortName: "ABBANK", name: "Ngân hàng TMCP An Bình (ABBANK)" },
  { bin: "970412", code: "PVCB", shortName: "PVcomBank", name: "Ngân hàng TMCP Đại Chúng Việt Nam (PVcomBank)" },
  { bin: "970427", code: "VAB", shortName: "VietABank", name: "Ngân hàng TMCP Việt Á (VietABank)" },
  { bin: "970419", code: "NCB", shortName: "NCB", name: "Ngân hàng TMCP Quốc Dân (NCB)" },
] as const;

const NAPAS_GUID = "A000000727";
const BIN_RE = /^\d{6}$/;
const ACCOUNT_RE = /^[A-Za-z0-9]{1,34}$/;

export function findBankByBin(bin: string | null | undefined): VietnamBank | null {
  if (!bin) return null;
  const clean = bin.replace(/\D/g, "");
  return VIETNAM_BANKS.find((bank) => bank.bin === clean) ?? null;
}

export function findBankByCode(code: string | null | undefined): VietnamBank | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  return (
    VIETNAM_BANKS.find(
      (bank) => bank.code === upper || bank.shortName.toUpperCase() === upper,
    ) ?? null
  );
}

/**
 * Strips Vietnamese diacritics and unsafe characters so every Vietnamese
 * banking app parses Tag 62.08 cleanly without encoding errors.
 */
export function sanitizeVietQRPurpose(
  raw: string | null | undefined,
  maxLen = 75,
): string {
  if (!raw) return "";
  const ascii = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[–—]/g, "-")
    .replace(/[^A-Za-z0-9 .,\-_/+:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const limit = Math.max(1, Math.min(99, maxLen));
  return ascii.slice(0, limit).trim();
}

function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return Buffer.byteLength(value, "utf8");
}

function tlv(id: string, value: string): string {
  const len = utf8ByteLength(value);
  if (len > 99) {
    throw new Error(`EMVCo TLV field ${id} exceeds 99 bytes (${len}).`);
  }
  return `${id}${String(len).padStart(2, "0")}${value}`;
}

/**
 * Standard EMVCo CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF,
 * no input/output reflection, final XOR 0x0000).
 * Test vector: "123456789" -> "29B1".
 */
export function computeCrc16CcittFalse(input: string): string {
  const bytes =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(input)
      : Uint8Array.from(Buffer.from(input, "utf8"));

  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export interface BuildVietQRInput {
  /** 6-digit NAPAS bank BIN (e.g. "970415" for VietinBank) */
  bankBin: string;
  /** Beneficiary bank account number */
  accountNumber: string;
  /** Optional integer VND amount (omit or <= 0 for open-amount QR) */
  amount?: number | null;
  /** Optional transfer content / purpose (auto-sanitized to safe ASCII) */
  purpose?: string | null;
  /** NAPAS IBFT service code: QRIBFTTA (to account, default) or QRIBFTTC (to card) */
  serviceCode?: "QRIBFTTA" | "QRIBFTTC";
}

/**
 * Generates an EMVCo / NAPAS247 VietQR payload string ready for local QR encoding
 * via `qrcode` (zero external network requests).
 */
export function buildVietQRPayload(input: BuildVietQRInput): string {
  const cleanBin = String(input.bankBin ?? "").replace(/\D/g, "");
  const cleanAccount = String(input.accountNumber ?? "").replace(/\s+/g, "");

  if (!BIN_RE.test(cleanBin)) {
    throw new Error("Mã BIN ngân hàng phải gồm đúng 6 chữ số (VD: 970415).");
  }
  if (!ACCOUNT_RE.test(cleanAccount)) {
    throw new Error("Số tài khoản ngân hàng không hợp lệ.");
  }

  const rawAmount = Number(input.amount ?? 0);
  const validAmount =
    Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount) : 0;
  const cleanPurpose = sanitizeVietQRPurpose(input.purpose);
  const serviceCode = input.serviceCode === "QRIBFTTC" ? "QRIBFTTC" : "QRIBFTTA";

  const isDynamic = validAmount > 0 || cleanPurpose.length > 0;

  // Tag 38: Merchant Account Information (NAPAS247 VietQR)
  const beneficiaryOrg = tlv("00", cleanBin) + tlv("01", cleanAccount);
  const merchantAccountInfo =
    tlv("00", NAPAS_GUID) + tlv("01", beneficiaryOrg) + tlv("02", serviceCode);

  const parts: string[] = [
    tlv("00", "01"),
    tlv("01", isDynamic ? "12" : "11"),
    tlv("38", merchantAccountInfo),
    tlv("53", "704"), // VND (ISO 4217)
  ];

  if (validAmount > 0) {
    parts.push(tlv("54", String(validAmount)));
  }

  parts.push(tlv("58", "VN"));

  if (cleanPurpose.length > 0) {
    parts.push(tlv("62", tlv("08", cleanPurpose)));
  }

  const bodyWithCrcTag = `${parts.join("")}6304`;
  const crc = computeCrc16CcittFalse(bodyWithCrcTag);
  return `${bodyWithCrcTag}${crc}`;
}

export function tryBuildVietQRPayload(input: BuildVietQRInput): string | null {
  try {
    return buildVietQRPayload(input);
  } catch {
    return null;
  }
}
