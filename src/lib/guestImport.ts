// قراءة قوائم المدعوين كما يكتبها الناس فعلاً: أسماء فقط، اسم ورقم في السطر نفسه،
// لصق من إكسل أو جهات الاتصال، أو ملف جدول. الناتج موحد وجاهز للإدراج.
import { normalizePhone, phoneKey, toLatinDigits } from "@/lib/phone";

export interface ParsedGuest {
  name: string;
  // الرقم بالصيغة الدولية إن كان صالحاً، وإلا كما كُتب حتى يصححه صاحب المناسبة
  phone: string | null;
  email: string | null;
  phoneValid: boolean;
}

export interface ParseResult {
  guests: ParsedGuest[];
  // أسطر لم نستطع قراءتها (بلا اسم مثلاً)
  skipped: number;
  // مكررون داخل النص نفسه أو موجودون مسبقاً في المناسبة
  duplicates: number;
}

const EMAIL_RE = /[^\s,;|<>()]+@[^\s,;|<>()]+\.[^\s,;|<>()]+/;
// رقم هاتف: يبدأ برقم أو + ويحوي 8 أرقام على الأقل مع فواصل اختيارية
const PHONE_RE = /(?:\+|00)?\d[\d\s\-().]{6,}\d/;
const SHORT_NUMBER_RE = /\+?\d{4,}/;
const HEADER_WORDS = /^(الاسم|اسم|اسم المدعو|الجوال|جوال|رقم الجوال|الهاتف|رقم|البريد|الايميل|الإيميل|name|full ?name|guest|phone|mobile|tel|email|e-mail)$/i;

const cleanName = (value: string) =>
  value
    .replace(/["'`]/g, "")
    .replace(/[,;|\t]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:.،]+|[\s\-–—:.،]+$/g, "")
    .trim();

const buildGuest = (name: string, rawPhone: string | null, email: string | null): ParsedGuest | null => {
  const cleaned = cleanName(name);
  if (!cleaned) return null;
  const normalized = normalizePhone(rawPhone);
  const typed = rawPhone ? toLatinDigits(rawPhone).trim() : "";
  return {
    name: cleaned,
    phone: normalized ?? (typed || null),
    email: email ? email.trim().toLowerCase() : null,
    phoneValid: normalized !== null,
  };
};

/** سطر واحد: «أحمد العتيبي، 0501234567» أو «أحمد 0501234567» أو «أحمد» فقط */
export const parseGuestLine = (line: string): ParsedGuest | null => {
  let rest = toLatinDigits(line).trim();
  if (!rest) return null;
  const email = rest.match(EMAIL_RE)?.[0] ?? null;
  if (email) rest = rest.replace(email, " ");
  // رقم كامل، وإلا فأي سلسلة أرقام قصيرة تُعامل كرقم ناقص يحتاج مراجعة، لا كجزء من الاسم
  const phone = rest.match(PHONE_RE)?.[0] ?? rest.match(SHORT_NUMBER_RE)?.[0] ?? null;
  if (phone) rest = rest.replace(phone, " ");
  return buildGuest(rest, phone, email);
};

const dedupe = (list: ParsedGuest[], existing: { guest_name: string; guest_phone: string | null }[]) => {
  const phones = new Set(existing.map((g) => phoneKey(g.guest_phone)).filter(Boolean) as string[]);
  const names = new Set(existing.filter((g) => !g.guest_phone).map((g) => g.guest_name.trim()));
  const guests: ParsedGuest[] = [];
  let duplicates = 0;
  for (const g of list) {
    const key = g.phoneValid ? phoneKey(g.phone) : null;
    if (key ? phones.has(key) : !g.phone && names.has(g.name)) {
      duplicates += 1;
      continue;
    }
    if (key) phones.add(key);
    else if (!g.phone) names.add(g.name);
    guests.push(g);
  }
  return { guests, duplicates };
};

/** نص ملصوق أو ملف CSV/TXT: مدعو في كل سطر */
export const parseGuestText = (raw: string, existing: { guest_name: string; guest_phone: string | null }[] = []): ParseResult => {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let skipped = 0;
  const parsed: ParsedGuest[] = [];
  lines.forEach((line, i) => {
    // سطر عناوين الأعمدة في أول الملف
    if (i === 0 && line.split(/[,;\t|]/).every((cell) => HEADER_WORDS.test(cell.trim().replace(/["']/g, "")))) return;
    const guest = parseGuestLine(line);
    if (guest) parsed.push(guest);
    else skipped += 1;
  });
  return { ...dedupe(parsed, existing), skipped };
};

/** صفوف جدول (إكسل): نتعرف على أعمدة الاسم والجوال والبريد من العناوين أو من شكل البيانات */
export const parseGuestRows = (rows: unknown[][], existing: { guest_name: string; guest_phone: string | null }[] = []): ParseResult => {
  const table = rows.map((r) => (r ?? []).map((c) => (c == null ? "" : String(c).trim()))).filter((r) => r.some(Boolean));
  if (!table.length) return { guests: [], skipped: 0, duplicates: 0 };

  const header = table[0];
  const hasHeader = header.some((c) => HEADER_WORDS.test(c));
  const body = hasHeader ? table.slice(1) : table;
  const width = Math.max(...table.map((r) => r.length));
  const find = (re: RegExp) => (hasHeader ? header.findIndex((c) => re.test(c)) : -1);

  let nameCol = find(/اسم|name|guest/i);
  let phoneCol = find(/جوال|هاتف|رقم|phone|mobile|tel/i);
  let emailCol = find(/بريد|ايميل|إيميل|mail/i);

  const share = (col: number, test: (cell: string) => boolean) =>
    body.length ? body.filter((r) => test(r[col] ?? "")).length / body.length : 0;
  const cols = Array.from({ length: width }, (_, i) => i);
  if (emailCol < 0) emailCol = cols.find((c) => share(c, (v) => EMAIL_RE.test(v)) > 0.5) ?? -1;
  if (phoneCol < 0) phoneCol = cols.find((c) => c !== emailCol && share(c, (v) => normalizePhone(v) !== null) > 0.5) ?? -1;
  if (nameCol < 0) nameCol = cols.find((c) => c !== emailCol && c !== phoneCol && share(c, (v) => /\p{L}/u.test(v)) > 0.5) ?? -1;

  let skipped = 0;
  const parsed: ParsedGuest[] = [];
  for (const row of body) {
    const guest = nameCol >= 0 ? buildGuest(row[nameCol] ?? "", phoneCol >= 0 ? row[phoneCol] || null : null, emailCol >= 0 ? row[emailCol] || null : null) : null;
    if (guest) parsed.push(guest);
    else skipped += 1;
  }
  return { ...dedupe(parsed, existing), skipped };
};

/** يقرأ ملفاً يرفعه المستخدم: إكسل (xlsx/xls) أو نص (csv/txt) */
export const parseGuestFile = async (file: File, existing: { guest_name: string; guest_phone: string | null }[] = []): Promise<ParseResult> => {
  if (/\.(xlsx|xls)$/i.test(file.name)) {
    const XLSX = await import("xlsx");
    const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = book.Sheets[book.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "" });
    return parseGuestRows(rows, existing);
  }
  return parseGuestText(await file.text(), existing);
};
