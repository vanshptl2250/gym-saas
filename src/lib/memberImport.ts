import readXlsxFile, { type CellValue, type Row } from 'read-excel-file/universal';
import writeXlsxFile, { type Row as WriteRow } from 'write-excel-file/universal';
import { getTodayIstIso, isValidIsoDate } from './date.ts';
import { formatInrFromPaise, parseInrToPaise } from './money.ts';
import { COUNTRY_PHONE_OPTIONS, DEFAULT_COUNTRY_CODE, normalizePhoneInput, sanitizeCountryCode } from './phone.ts';
import type { MembershipPlan, PaymentMethod } from '../types/domain.ts';

export type MemberImportFieldKey =
  | 'full_name'
  | 'phone'
  | 'phone_country_code'
  | 'email'
  | 'date_of_birth'
  | 'joined_at'
  | 'notes'
  | 'plan_name'
  | 'plan_start_date'
  | 'amount_paid'
  | 'payment_method';

export type ColumnMapping = Record<MemberImportFieldKey, number | null>;

export interface SpreadsheetSheet {
  name: string;
  headerRowIndex: number;
  headers: string[];
  rows: Array<{ rowNumber: number; cells: Row }>;
}

export interface ParsedMemberImportRow {
  id: string;
  rowNumber: number;
  full_name: string;
  phone: string;
  phone_country_code: string;
  email?: string;
  date_of_birth?: string;
  joined_at: string;
  notes: string;
  rawPlanName: string;
  matchedPlan: MembershipPlan | null;
  planStartDate: string;
  initialPayment: {
    amount_paise: number;
    method: PaymentMethod;
    payment_date: string;
  } | null;
  status: 'ready' | 'duplicate_existing' | 'duplicate_file' | 'invalid';
  issues: string[];
}

export interface BuildPreviewOptions {
  rows: Array<{ rowNumber: number; cells: Row }>;
  mapping: ColumnMapping;
  existingPhones: ReadonlySet<string>;
  plans: readonly MembershipPlan[];
  allowPlanAssignment: boolean;
  allowPaymentRecording: boolean;
  todayIst?: string;
}

export const MAX_EXCEL_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;

const FIELD_HEADER_ALIASES: Record<MemberImportFieldKey, readonly string[]> = {
  full_name: [
    'full name',
    'fullname',
    'member name',
    'name',
    'client name',
    'customer name',
    'student name',
    'member full name',
  ],
  phone: [
    'phone',
    'mobile',
    'mobile no',
    'mobile number',
    'phone no',
    'phone number',
    'contact',
    'contact no',
    'contact number',
    'whatsapp',
    'whatsapp no',
    'whatsapp number',
    'cell',
    'telephone',
  ],
  phone_country_code: [
    'country code',
    'dial code',
    'isd',
    'isd code',
    'phone code',
    'phone country code',
  ],
  email: ['email', 'email id', 'email address', 'e mail', 'mail'],
  date_of_birth: ['dob', 'date of birth', 'birth date', 'birthdate', 'birthday'],
  joined_at: [
    'joined at',
    'joined date',
    'join date',
    'joining date',
    'date of joining',
    'doj',
    'admission date',
    'joined',
    'joined on',
  ],
  notes: ['notes', 'note', 'remarks', 'remark', 'comments', 'comment', 'health notes', 'goal'],
  plan_name: ['plan', 'plan name', 'membership plan', 'package', 'tier', 'subscription'],
  plan_start_date: ['plan start date', 'plan start', 'start date', 'membership start', 'valid from'],
  amount_paid: ['amount paid', 'paid amount', 'paid', 'fee paid', 'amount', 'fees', 'collected'],
  payment_method: ['payment method', 'payment mode', 'mode', 'method', 'paid via'],
};

const ALL_FIELD_KEYS: readonly MemberImportFieldKey[] = [
  'full_name',
  'phone',
  'phone_country_code',
  'email',
  'date_of_birth',
  'joined_at',
  'notes',
  'plan_name',
  'plan_start_date',
  'amount_paid',
  'payment_method',
];

const MONTHS: Readonly<Record<string, number>> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function normalizeHeaderToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[*()]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function cellToString(cell: CellValue | null | undefined): string {
  if (cell === null || cell === undefined) {
    return '';
  }
  if (cell instanceof Date) {
    return formatUtcDateToIso(cell);
  }
  return String(cell).trim();
}

function formatUtcDateToIso(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses spreadsheet cells into an ISO YYYY-MM-DD date string.
 * Supports Excel Date objects, Excel 1900 serial numbers, ISO YYYY-MM-DD, DD/MM/YYYY, and D MMM YYYY.
 */
export function parseSpreadsheetDate(
  cell: CellValue | null | undefined,
): { ok: true; iso: string } | { ok: false; error: string } {
  if (cell === null || cell === undefined) {
    return { ok: true, iso: '' };
  }

  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) {
      return { ok: false, error: 'Invalid spreadsheet date cell.' };
    }
    const iso = formatUtcDateToIso(cell);
    return isValidIsoDate(iso) ? { ok: true, iso } : { ok: false, error: 'Invalid date value.' };
  }

  if (typeof cell === 'number') {
    if (!Number.isFinite(cell) || cell < 1 || cell > 2958465) {
      return { ok: false, error: 'Invalid Excel serial date.' };
    }
    const ms = Date.UTC(1899, 11, 30) + Math.floor(cell) * 86_400_000;
    const iso = formatUtcDateToIso(new Date(ms));
    return isValidIsoDate(iso) ? { ok: true, iso } : { ok: false, error: 'Invalid Excel serial date.' };
  }

  if (typeof cell === 'boolean') {
    return { ok: false, error: 'Date cell cannot be a boolean.' };
  }

  const raw = cell.trim();
  if (!raw) {
    return { ok: true, iso: '' };
  }

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(raw);
  if (isoMatch) {
    const candidate = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    return isValidIsoDate(candidate)
      ? { ok: true, iso: candidate }
      : { ok: false, error: `Invalid date "${raw}".` };
  }

  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(raw);
  if (dmyMatch) {
    let day = Number(dmyMatch[1]);
    let month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month > 12 && day >= 1 && day <= 12) {
      [day, month] = [month, day];
    }
    const candidate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isValidIsoDate(candidate)
      ? { ok: true, iso: candidate }
      : { ok: false, error: `Invalid date "${raw}".` };
  }

  const namedMonthMatch = /^(\d{1,2})[-\s]([A-Za-z]+)[-\s,]+\s*(\d{4})$/.exec(raw);
  if (namedMonthMatch) {
    const day = Number(namedMonthMatch[1]);
    const month = MONTHS[namedMonthMatch[2].toLowerCase()];
    const year = Number(namedMonthMatch[3]);
    if (month) {
      const candidate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (isValidIsoDate(candidate)) {
        return { ok: true, iso: candidate };
      }
    }
  }

  return { ok: false, error: `Unrecognized date format "${raw}" (use YYYY-MM-DD or DD/MM/YYYY).` };
}

export function detectColumnMapping(headers: readonly string[]): ColumnMapping {
  const mapping: ColumnMapping = {
    full_name: null,
    phone: null,
    phone_country_code: null,
    email: null,
    date_of_birth: null,
    joined_at: null,
    notes: null,
    plan_name: null,
    plan_start_date: null,
    amount_paid: null,
    payment_method: null,
  };

  const normalizedHeaders = headers.map((h) => normalizeHeaderToken(h));
  const usedCols = new Set<number>();

  // Pass 1: exact alias matches first so "Plan Name" does not match "Name"
  for (const field of ALL_FIELD_KEYS) {
    const aliases = FIELD_HEADER_ALIASES[field];
    const colIndex = normalizedHeaders.findIndex(
      (token, idx) => !usedCols.has(idx) && token !== '' && aliases.includes(token),
    );
    if (colIndex >= 0) {
      mapping[field] = colIndex;
      usedCols.add(colIndex);
    }
  }

  // Pass 2: fuzzy prefix/contains matching for remaining unmapped fields
  for (const field of ALL_FIELD_KEYS) {
    if (mapping[field] !== null) continue;
    const aliases = FIELD_HEADER_ALIASES[field];
    const colIndex = normalizedHeaders.findIndex((token, idx) => {
      if (usedCols.has(idx) || !token) return false;
      if (field === 'full_name' && (token.includes('id') || token.includes('code') || token.includes('plan'))) {
        return false;
      }
      return aliases.some((alias) => alias.length >= 4 && token.includes(alias));
    });
    if (colIndex >= 0) {
      mapping[field] = colIndex;
      usedCols.add(colIndex);
    }
  }

  return mapping;
}

function findHeaderRowIndex(rawRows: readonly Row[]): number {
  const limit = Math.min(rawRows.length, 10);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < limit; i++) {
    const row = rawRows[i];
    const stringCells = row.map((c) => cellToString(c));
    const nonEmptyCount = stringCells.filter(Boolean).length;
    if (nonEmptyCount === 0) continue;

    const candidateMapping = detectColumnMapping(stringCells);
    let score = 0;
    for (const key of ALL_FIELD_KEYS) {
      if (candidateMapping[key] !== null) {
        score += key === 'full_name' || key === 'phone' ? 3 : 1;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestScore <= 0) {
    const firstNonEmpty = rawRows.findIndex((row) => row.some((c) => cellToString(c) !== ''));
    return firstNonEmpty >= 0 ? firstNonEmpty : 0;
  }
  return bestIdx;
}

function buildSheetFromRawRows(name: string, rawRows: readonly Row[]): SpreadsheetSheet {
  const headerRowIndex = findHeaderRowIndex(rawRows);
  const headerRow = rawRows[headerRowIndex] ?? [];
  const maxCols = Math.max(
    headerRow.length,
    ...rawRows.slice(headerRowIndex + 1).map((r) => r.length),
  );

  const headers: string[] = [];
  for (let col = 0; col < maxCols; col++) {
    const label = cellToString(headerRow[col]);
    headers.push(label || `Column ${col + 1}`);
  }

  const dataRows: Array<{ rowNumber: number; cells: Row }> = [];
  for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
    const row = rawRows[i];
    const hasAnyValue = row.some((cell) => cellToString(cell) !== '');
    if (!hasAnyValue) continue;
    dataRows.push({
      rowNumber: i + 1,
      cells: row,
    });
  }

  return {
    name,
    headerRowIndex,
    headers,
    rows: dataRows,
  };
}

function detectCsvDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const commas = (firstLine.match(/,/g) ?? []).length;
  const semicolons = (firstLine.match(/;/g) ?? []).length;
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  if (tabs > commas && tabs >= semicolons) return '\t';
  if (semicolons > commas && semicolons > 0) return ';';
  return ',';
}

export function parseCsvToRows(rawText: string): Row[] {
  const text = rawText.replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(text);
  const rows: Row[] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows;
}

export async function parseSpreadsheetFile(file: File | Blob, fileName: string): Promise<SpreadsheetSheet[]> {
  if (file.size > MAX_EXCEL_FILE_BYTES) {
    throw new Error('Spreadsheet file is larger than 10 MB. Split it into smaller batches and retry.');
  }

  const lowerName = fileName.trim().toLowerCase();
  if (lowerName.endsWith('.xls')) {
    throw new Error(
      'Legacy .xls (Excel 97-2003) format is not supported. Save the sheet as .xlsx or .csv in Excel and upload again.',
    );
  }

  if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || file.type === 'text/csv') {
    const text = await file.text();
    const rawRows = parseCsvToRows(text);
    const sheet = buildSheetFromRawRows('CSV Sheet', rawRows);
    if (sheet.rows.length === 0) {
      throw new Error('The CSV file contains headers only or is empty.');
    }
    if (sheet.rows.length > MAX_IMPORT_ROWS) {
      throw new Error(`Spreadsheet has ${sheet.rows.length} rows. Maximum supported per upload is ${MAX_IMPORT_ROWS}.`);
    }
    return [sheet];
  }

  const workbookSheets = await readXlsxFile(file);
  if (workbookSheets.length === 0) {
    throw new Error('No worksheets found inside the Excel file.');
  }

  const parsedSheets = workbookSheets
    .map((sheet) => buildSheetFromRawRows(sheet.sheet, sheet.data))
    .filter((sheet) => sheet.headers.length > 0);

  const nonEmptySheets = parsedSheets.filter((sheet) => sheet.rows.length > 0);
  if (nonEmptySheets.length === 0) {
    throw new Error('The uploaded Excel workbook does not contain any member rows.');
  }

  for (const sheet of nonEmptySheets) {
    if (sheet.rows.length > MAX_IMPORT_ROWS) {
      throw new Error(
        `Sheet "${sheet.name}" has ${sheet.rows.length} rows. Maximum supported per upload is ${MAX_IMPORT_ROWS}.`,
      );
    }
  }

  return nonEmptySheets;
}

function inferCountryCodeFromPhone(rawPhone: string, explicitCode?: string): string {
  const cleanedExplicit = explicitCode?.trim() ?? '';
  if (cleanedExplicit) {
    const normalized = cleanedExplicit.startsWith('+')
      ? cleanedExplicit
      : /^\d{1,4}$/.test(cleanedExplicit)
        ? `+${cleanedExplicit}`
        : '';
    if (normalized) {
      return sanitizeCountryCode(normalized);
    }
  }

  const trimmedPhone = rawPhone.trim();
  if (trimmedPhone.startsWith('+')) {
    const digitsOnly = trimmedPhone.replace(/\D/g, '');
    const sortedByDialLength = [...COUNTRY_PHONE_OPTIONS].sort(
      (a, b) => b.dial.length - a.dial.length,
    );
    for (const opt of sortedByDialLength) {
      const dialDigits = opt.dial.slice(1);
      if (digitsOnly.length === dialDigits.length + 10 && digitsOnly.startsWith(dialDigits)) {
        return opt.dial;
      }
    }
  }

  return DEFAULT_COUNTRY_CODE;
}

function resolveMembershipPlan(
  rawPlanName: string,
  plans: readonly MembershipPlan[],
): MembershipPlan | null {
  const normalizedNeedle = rawPlanName.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalizedNeedle) return null;

  const activePlans = plans.filter((p) => p.active);
  const exact = activePlans.find(
    (p) => p.name.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedNeedle,
  );
  if (exact) return exact;

  const partialMatches = activePlans.filter((p) => {
    const candidate = p.name.trim().toLowerCase().replace(/\s+/g, ' ');
    return candidate.includes(normalizedNeedle) || normalizedNeedle.includes(candidate);
  });
  return partialMatches.length === 1 ? partialMatches[0] : null;
}

function parsePaymentMethodCell(raw: string): PaymentMethod | null {
  const token = raw.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!token) return 'upi';
  if (['upi', 'gpay', 'google pay', 'phonepe', 'paytm', 'bhim'].includes(token)) return 'upi';
  if (['cash', 'cash counter'].includes(token)) return 'cash';
  if (['card', 'debit', 'credit', 'pos', 'debit card', 'credit card'].includes(token)) return 'card';
  if (['bank transfer', 'bank', 'neft', 'imps', 'rtgs', 'transfer'].includes(token)) {
    return 'bank_transfer';
  }
  return null;
}

function getCell(row: Row, colIndex: number | null): CellValue | null {
  if (colIndex === null || colIndex < 0 || colIndex >= row.length) {
    return null;
  }
  return row[colIndex] ?? null;
}

export function buildMemberImportPreview(options: BuildPreviewOptions): ParsedMemberImportRow[] {
  const {
    rows,
    mapping,
    existingPhones,
    plans,
    allowPlanAssignment,
    allowPaymentRecording,
    todayIst = getTodayIstIso(),
  } = options;

  const seenFilePhones = new Set<string>();
  const results: ParsedMemberImportRow[] = [];

  for (const row of rows) {
    const rawName = cellToString(getCell(row.cells, mapping.full_name));
    const rawPhone = cellToString(getCell(row.cells, mapping.phone));
    const rawCountryCode = cellToString(getCell(row.cells, mapping.phone_country_code));
    const rawEmail = cellToString(getCell(row.cells, mapping.email));
    const dobCell = getCell(row.cells, mapping.date_of_birth);
    const joinedCell = getCell(row.cells, mapping.joined_at);
    const rawNotes = cellToString(getCell(row.cells, mapping.notes));
    const rawPlanName = cellToString(getCell(row.cells, mapping.plan_name));
    const planStartCell = getCell(row.cells, mapping.plan_start_date);
    const rawAmountPaid = cellToString(getCell(row.cells, mapping.amount_paid));
    const rawMethod = cellToString(getCell(row.cells, mapping.payment_method));

    const issues: string[] = [];

    if (rawName.length < 2) {
      issues.push('Full name must be at least 2 characters');
    }

    const inferredCode = inferCountryCodeFromPhone(rawPhone, rawCountryCode);
    const phoneCheck = normalizePhoneInput(rawPhone, inferredCode);
    if (!phoneCheck.ok) {
      issues.push('Enter a valid 10-digit mobile number');
    }

    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      issues.push('Invalid email address');
    }

    const dobParsed = parseSpreadsheetDate(dobCell);
    if (!dobParsed.ok) {
      issues.push(`DOB: ${dobParsed.error}`);
    }

    const joinedParsed = parseSpreadsheetDate(joinedCell);
    if (!joinedParsed.ok) {
      issues.push(`Joined Date: ${joinedParsed.error}`);
    }
    const resolvedJoinedAt = joinedParsed.ok && joinedParsed.iso ? joinedParsed.iso : todayIst;

    let matchedPlan: MembershipPlan | null = null;
    let planStartDate = resolvedJoinedAt;
    let initialPayment: ParsedMemberImportRow['initialPayment'] = null;

    if (allowPlanAssignment && rawPlanName) {
      matchedPlan = resolveMembershipPlan(rawPlanName, plans);
      if (!matchedPlan) {
        issues.push(`Active plan "${rawPlanName}" not found`);
      } else {
        const planStartParsed = parseSpreadsheetDate(planStartCell);
        if (!planStartParsed.ok) {
          issues.push(`Plan Start Date: ${planStartParsed.error}`);
        } else if (planStartParsed.iso) {
          planStartDate = planStartParsed.iso;
        }
      }
    }

    if (allowPlanAssignment && allowPaymentRecording && rawAmountPaid) {
      if (!matchedPlan) {
        issues.push('Amount Paid requires a valid Plan on the same row');
      } else {
        const moneyCheck = parseInrToPaise(rawAmountPaid);
        if (!moneyCheck.ok) {
          issues.push(`Amount Paid: ${moneyCheck.error}`);
        } else if (moneyCheck.paise > 0) {
          const parsedMethod = parsePaymentMethodCell(rawMethod);
          if (!parsedMethod) {
            issues.push(`Unknown payment method "${rawMethod}" (use UPI, Cash, Card, or Bank Transfer)`);
          } else {
            initialPayment = {
              amount_paise: moneyCheck.paise,
              method: parsedMethod,
              payment_date: todayIst,
            };
          }
        }
      }
    }

    let status: ParsedMemberImportRow['status'] = 'ready';
    const cleanPhone = phoneCheck.ok ? phoneCheck.digits10 : rawPhone;

    if (phoneCheck.ok) {
      if (existingPhones.has(phoneCheck.digits10)) {
        status = 'duplicate_existing';
        issues.unshift('Already registered in gym');
      } else if (seenFilePhones.has(phoneCheck.digits10)) {
        status = 'duplicate_file';
        issues.unshift('Duplicate phone in spreadsheet');
      } else {
        seenFilePhones.add(phoneCheck.digits10);
      }
    }

    if (issues.length > 0 && status === 'ready') {
      status = 'invalid';
    }

    results.push({
      id: `row-${row.rowNumber}`,
      rowNumber: row.rowNumber,
      full_name: rawName,
      phone: cleanPhone,
      phone_country_code: phoneCheck.ok ? phoneCheck.countryCode : inferredCode,
      email: rawEmail || undefined,
      date_of_birth: dobParsed.ok && dobParsed.iso ? dobParsed.iso : undefined,
      joined_at: resolvedJoinedAt,
      notes: rawNotes,
      rawPlanName,
      matchedPlan,
      planStartDate,
      initialPayment,
      status,
      issues,
    });
  }

  return results;
}

export async function buildSampleMembersTemplateBlob(options: {
  plans: readonly MembershipPlan[];
  includePlanColumns: boolean;
  includePaymentColumns: boolean;
  todayIst?: string;
}): Promise<Blob> {
  const { plans, includePlanColumns, includePaymentColumns, todayIst = getTodayIstIso() } = options;
  const activePlans = plans.filter((p) => p.active);
  const samplePlan = activePlans[0] ?? null;
  const samplePlanPriceRupees = samplePlan ? Math.round(samplePlan.price_paise / 100) : 1500;

  const headerRow: WriteRow = [
    { value: 'Full Name *', fontWeight: 'bold' },
    { value: 'Mobile Number *', fontWeight: 'bold' },
    { value: 'Country Code', fontWeight: 'bold' },
    { value: 'Email', fontWeight: 'bold' },
    { value: 'Date of Birth', fontWeight: 'bold' },
    { value: 'Joined Date', fontWeight: 'bold' },
    { value: 'Notes', fontWeight: 'bold' },
  ];

  const row1: WriteRow = [
    { value: 'Aarav Sharma', type: String },
    { value: '9876543210', type: String },
    { value: '+91', type: String },
    { value: 'aarav@example.com', type: String },
    { value: '1998-05-14', type: String },
    { value: todayIst, type: String },
    { value: 'Morning batch', type: String },
  ];

  const row2: WriteRow = [
    { value: 'Priya Nair', type: String },
    { value: '9822011223', type: String },
    { value: '+91', type: String },
    { value: '', type: String },
    { value: '2000-11-22', type: String },
    { value: todayIst, type: String },
    { value: 'Strength training', type: String },
  ];

  if (includePlanColumns) {
    headerRow.push({ value: 'Membership Plan', fontWeight: 'bold' });
    headerRow.push({ value: 'Plan Start Date', fontWeight: 'bold' });
    const planName = samplePlan?.name ?? '';
    row1.push({ value: planName, type: String });
    row1.push({ value: todayIst, type: String });
    row2.push({ value: '', type: String });
    row2.push({ value: '', type: String });
  }

  if (includePlanColumns && includePaymentColumns) {
    headerRow.push({ value: 'Amount Paid (INR)', fontWeight: 'bold' });
    headerRow.push({ value: 'Payment Method', fontWeight: 'bold' });
    row1.push({
      value: samplePlan ? samplePlanPriceRupees : '',
      type: samplePlan ? Number : String,
    });
    row1.push({ value: samplePlan ? 'UPI' : '', type: String });
    row2.push({ value: '', type: String });
    row2.push({ value: '', type: String });
  }

  const columns = headerRow.map((cell) => {
    const text = cell && typeof cell === 'object' && 'value' in cell ? String(cell.value ?? '') : '';
    return {
      width: Math.max(16, text.length + 5),
    };
  });

  const result = await writeXlsxFile([headerRow, row1, row2], {
    sheet: 'Members',
    columns,
  });
  return result.toBlob();
}

export function formatImportedRowPlanSummary(row: ParsedMemberImportRow): string {
  if (!row.matchedPlan) {
    return row.rawPlanName ? `Not found: ${row.rawPlanName}` : 'No plan (Inactive)';
  }
  const base = `${row.matchedPlan.name}`;
  if (row.initialPayment && row.initialPayment.amount_paise > 0) {
    return `${base} • Paid ${formatInrFromPaise(row.initialPayment.amount_paise)}`;
  }
  return base;
}
