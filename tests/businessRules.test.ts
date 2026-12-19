import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCalendarMonthCells,
  formatCalendarMonthTitle,
  getIstMonthKey,
  shiftMonthKey,
} from '../src/lib/calendar.ts';
import { buildReceptionQrCheckinUrl, isPreviewOrLocalOrigin } from '../src/lib/qrUrl.ts';
import {
  addDaysToIsoDate,
  buildIstCheckinTimestamp,
  calculateMembershipEndDate,
  suggestRenewalStartDate,
  toIstDateFromTimestamp,
  validateAttendanceDate,
} from '../src/lib/date.ts';
import { addPaise, formatInrFromPaise, parseInrToPaise } from '../src/lib/money.ts';
import { matchesMemberAttendanceId, resolveEffectiveMemberStatus } from '../src/lib/memberLifecycle.ts';
import { canAccessRoute, getRoleCapabilities } from '../src/lib/permissions.ts';
import { formatPhoneDisplay, normalizePhoneInput } from '../src/lib/phone.ts';
import {
  buildMonthlyTrendSeries,
  buildPlanDistribution,
  computeSaasOverviewKpis,
  formatPlatformLabel,
  serializeTransactionsCsv,
} from '../src/lib/platformAnalytics.ts';
import {
  buildPlatformAdminPath,
  parsePlatformAdminLocation,
} from '../src/lib/adminRouter.ts';
import { parseAppLocation } from '../src/lib/router.ts';
import {
  DEFAULT_COUNTRY_NAME,
  formatGymLocation,
  getCitiesForState,
  getCountryNames,
  getDialCodeForCountry,
  getStatesForCountry,
  parseGymLocation,
} from '../src/lib/locations.ts';
import {
  buildMemberImportPreview,
  buildSampleMembersTemplateBlob,
  detectColumnMapping,
  parseCsvToRows,
  parseSpreadsheetDate,
  parseSpreadsheetFile,
} from '../src/lib/memberImport.ts';

test('exact INR paise parsing avoids floating-point drift', () => {
  const a = parseInrToPaise('19.99');
  const b = parseInrToPaise('0.01');
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  if (a.ok && b.ok) {
    assert.equal(a.paise, 1999);
    assert.equal(b.paise, 1);
    assert.equal(addPaise(a.paise, b.paise), 2000);
    assert.equal(formatInrFromPaise(addPaise(a.paise, b.paise)), '₹20');
  }

  const formatted = parseInrToPaise('₹1,24,999.50');
  assert.equal(formatted.ok, true);
  if (formatted.ok) {
    assert.equal(formatted.paise, 12499950);
    assert.equal(formatInrFromPaise(formatted.paise, { showDecimals: 'always' }), '₹1,24,999.50');
  }

  assert.equal(parseInrToPaise('-100').ok, false);
  assert.equal(parseInrToPaise('12.345').ok, false);
});

test('country-aware 10-digit phone normalization and formatting', () => {
  const validIn = normalizePhoneInput('+91 98801-23456', '+91');
  assert.equal(validIn.ok, true);
  if (validIn.ok) {
    assert.equal(validIn.digits10, '9880123456');
    assert.equal(validIn.countryCode, '+91');
    assert.equal(formatPhoneDisplay(validIn.digits10, validIn.countryCode), '+91 98801 23456');
  }

  // Non-Indian digits (starting with 0-5) are allowed as long as length is 10 digits
  const validUs = normalizePhoneInput('+1 (123) 456-7890', '+1');
  assert.equal(validUs.ok, true);
  if (validUs.ok) {
    assert.equal(validUs.digits10, '1234567890');
    assert.equal(validUs.countryCode, '+1');
    assert.equal(formatPhoneDisplay(validUs.digits10, validUs.countryCode), '+1 12345 67890');
  }

  assert.equal(normalizePhoneInput('1234567890', '+44').ok, true);
  assert.equal(normalizePhoneInput('09880123456', '+91').ok, true);
  assert.equal(normalizePhoneInput('98801', '+91').ok, false);
  assert.equal(normalizePhoneInput('1234567890123', '+91').ok, false);
});

test('inclusive plan end date and renewal continuity', () => {
  const end1 = calculateMembershipEndDate('2026-12-01', 30);
  assert.equal(end1, '2026-12-30');

  // Renewing while active continues seamlessly the day after existing end_date
  const renewStart = suggestRenewalStartDate(end1, '2026-12-15');
  assert.equal(renewStart, '2026-12-31');
  const end2 = calculateMembershipEndDate(renewStart, 30);
  assert.equal(end2, '2027-01-29');

  // Two consecutive 30-day plans cover 60 continuous calendar days
  assert.equal(addDaysToIsoDate('2026-12-01', 59), end2);

  // Renewing an already-expired plan starts today
  assert.equal(suggestRenewalStartDate('2026-11-20', '2026-12-01'), '2026-12-01');
});

test('previous-day attendance date validation and IST timestamp generation', () => {
  const todayIst = '2026-12-02';
  const yesterdayIst = addDaysToIsoDate(todayIst, -1);
  const olderDayIst = addDaysToIsoDate(todayIst, -10);
  const futureDayIst = addDaysToIsoDate(todayIst, 1);

  assert.deepEqual(validateAttendanceDate(undefined, todayIst), {
    ok: true,
    dateIso: todayIst,
  });
  assert.deepEqual(validateAttendanceDate(yesterdayIst, todayIst), {
    ok: true,
    dateIso: yesterdayIst,
  });
  assert.deepEqual(validateAttendanceDate(olderDayIst, todayIst), {
    ok: true,
    dateIso: olderDayIst,
  });

  const invalidRes = validateAttendanceDate('2026-02-30', todayIst);
  assert.equal(invalidRes.ok, false);

  const futureRes = validateAttendanceDate(futureDayIst, todayIst);
  assert.equal(futureRes.ok, false);

  // Backdated UTC timestamp converts deterministically back to the chosen IST calendar date
  const backdatedTs = buildIstCheckinTimestamp(yesterdayIst, todayIst);
  assert.equal(toIstDateFromTimestamp(backdatedTs), yesterdayIst);
});

test('expired membership deactivates account and QR Member ID matching works flexibly', () => {
  // Any expired or missing plan makes account inactive regardless of stored raw status
  assert.equal(resolveEffectiveMemberStatus('active', 'expired'), 'inactive');
  assert.equal(resolveEffectiveMemberStatus('inactive', 'expired'), 'inactive');
  assert.equal(resolveEffectiveMemberStatus('active', 'none'), 'inactive');
  assert.equal(resolveEffectiveMemberStatus('inactive', 'none'), 'inactive');

  // Active / expiring_soon / upcoming plans keep account active when stored active
  assert.equal(resolveEffectiveMemberStatus('active', 'active'), 'active');
  assert.equal(resolveEffectiveMemberStatus('active', 'expiring_soon'), 'active');
  assert.equal(resolveEffectiveMemberStatus('active', 'upcoming'), 'active');

  // Reception QR Member ID matching accepts sequential IDs (1, 2), spaces, #prefix, or legacy IV-* IDs
  assert.equal(matchesMemberAttendanceId('1', '1'), true);
  assert.equal(matchesMemberAttendanceId('1', ' 1 '), true);
  assert.equal(matchesMemberAttendanceId('1', '#1'), true);
  assert.equal(matchesMemberAttendanceId('1', 'iv-1'), true);
  assert.equal(matchesMemberAttendanceId('1', '2'), false);
  assert.equal(matchesMemberAttendanceId('IV-1001', 'IV-1001'), true);
  assert.equal(matchesMemberAttendanceId('IV-1001', ' iv-1001 '), true);
  assert.equal(matchesMemberAttendanceId('IV-1001', '1001'), true);
  assert.equal(matchesMemberAttendanceId('IV-1001', 'IV-1002'), false);
  assert.equal(matchesMemberAttendanceId('1', ''), false);
});

test('dynamic monthly attendance calendar builds aligned weekday offsets and month rollovers', () => {
  assert.equal(getIstMonthKey('2026-12-02'), '2026-12');
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
  assert.equal(formatCalendarMonthTitle('2026-12'), 'December 2026');

  // 2026-12-01 is Tuesday (Sun=0, Mon=1, Tue=2 -> 2 leading spacers + 31 days)
  const decCells = buildCalendarMonthCells('2026-12', '2026-12-02');
  assert.equal(decCells.length, 2 + 31);
  assert.equal(decCells[0], null);
  assert.equal(decCells[1], null);
  assert.deepEqual(decCells[2], {
    dateIso: '2026-12-01',
    dayNumber: 1,
    isToday: false,
    isFuture: false,
  });
  assert.deepEqual(decCells[3], {
    dateIso: '2026-12-02',
    dayNumber: 2,
    isToday: true,
    isFuture: false,
  });
  assert.deepEqual(decCells[4], {
    dateIso: '2026-12-03',
    dayNumber: 3,
    isToday: false,
    isFuture: true,
  });

  // Leap year Feb 2024 has 29 days; non-leap Feb 2026 has 28 days (Sun start -> 0 spacers)
  const feb2026 = buildCalendarMonthCells('2026-02', '2026-12-02');
  assert.equal(feb2026.filter(Boolean).length, 28);
  const feb2024 = buildCalendarMonthCells('2024-02', '2026-12-02');
  assert.equal(feb2024.filter(Boolean).length, 29);
});

test('reception QR links stay isolated per gym tenant and bypass Vercel preview/local auth', () => {
  assert.equal(isPreviewOrLocalOrigin('127.0.0.1'), true);
  assert.equal(isPreviewOrLocalOrigin('localhost'), true);
  assert.equal(isPreviewOrLocalOrigin('gym-saas-git-main-vanshptl2250s-projects.vercel.app'), true);
  assert.equal(isPreviewOrLocalOrigin('thegymsaas.vercel.app'), false);

  const fromPreviewGymA = buildReceptionQrCheckinUrl(
    'https://gym-saas-abc123-vanshptl2250s-projects.vercel.app/attendance',
    'gym-uuid-a',
  );
  const fromPreviewGymB = buildReceptionQrCheckinUrl(
    'https://gym-saas-abc123-vanshptl2250s-projects.vercel.app/attendance',
    'gym-uuid-b',
  );

  assert.equal(fromPreviewGymA.redirectedFromPreviewOrLocal, true);
  assert.equal(fromPreviewGymA.url, 'https://thegymsaas.vercel.app/?checkin=gym-uuid-a');
  assert.equal(fromPreviewGymB.url, 'https://thegymsaas.vercel.app/?checkin=gym-uuid-b');
  assert.notEqual(fromPreviewGymA.url, fromPreviewGymB.url);

  const fromProd = buildReceptionQrCheckinUrl('https://thegymsaas.vercel.app/', 'gym-uuid-a');
  assert.equal(fromProd.redirectedFromPreviewOrLocal, false);
  assert.equal(fromProd.url, 'https://thegymsaas.vercel.app/?checkin=gym-uuid-a');
});

test('role-based capabilities restrict routes, financials, and actions per staff role', () => {
  const owner = getRoleCapabilities('owner');
  assert.equal(owner.viewFinancials, true);
  assert.equal(owner.manageStaff, true);
  assert.equal(owner.managePlans, true);
  assert.equal(owner.assignPlans, true);
  assert.equal(owner.backfillAttendance, true);
  assert.equal(canAccessRoute('owner', 'staff'), true);
  assert.equal(canAccessRoute('owner', 'settings'), true);
  assert.equal(canAccessRoute('owner', 'payments'), true);

  const manager = getRoleCapabilities('manager');
  assert.equal(manager.viewFinancials, true);
  assert.equal(manager.recordPayments, true);
  assert.equal(manager.managePlans, true);
  assert.equal(manager.assignPlans, true);
  assert.equal(manager.viewReports, true);
  assert.equal(manager.manageStaff, false);
  assert.equal(manager.reversePayments, false);
  assert.equal(manager.backfillAttendance, false);
  assert.equal(canAccessRoute('manager', 'payments'), true);
  assert.equal(canAccessRoute('manager', 'staff'), false);
  assert.equal(canAccessRoute('manager', 'settings'), false);

  const receptionist = getRoleCapabilities('receptionist');
  assert.equal(receptionist.manageMembers, true);
  assert.equal(receptionist.assignPlans, true);
  assert.equal(receptionist.markTodayAttendance, true);
  assert.equal(receptionist.viewQrPoster, true);
  assert.equal(receptionist.viewFinancials, false);
  assert.equal(receptionist.recordPayments, false);
  assert.equal(receptionist.managePlans, false);
  assert.equal(receptionist.viewReports, false);
  assert.equal(receptionist.manageSettings, false);
  assert.equal(canAccessRoute('receptionist', 'dashboard'), true);
  assert.equal(canAccessRoute('receptionist', 'members'), true);
  assert.equal(canAccessRoute('receptionist', 'attendance'), true);
  assert.equal(canAccessRoute('receptionist', 'payments'), false);
  assert.equal(canAccessRoute('receptionist', 'plans'), false);
  assert.equal(canAccessRoute('receptionist', 'reports'), false);
  assert.equal(canAccessRoute('receptionist', 'staff'), false);
  assert.equal(canAccessRoute('receptionist', 'settings'), false);

  const trainer = getRoleCapabilities('trainer');
  assert.equal(trainer.markTodayAttendance, true);
  assert.equal(trainer.manageMembers, false);
  assert.equal(trainer.assignPlans, false);
  assert.equal(trainer.managePlans, false);
  assert.equal(trainer.viewFinancials, false);
  assert.equal(trainer.viewQrPoster, false);
  assert.equal(canAccessRoute('trainer', 'attendance'), true);
  assert.equal(canAccessRoute('trainer', 'plans'), false);
  assert.equal(canAccessRoute('trainer', 'staff'), false);
  assert.equal(canAccessRoute('trainer', 'settings'), false);
});

test('dependent Country -> State -> City catalog defaults to India and filters cleanly', () => {
  const countries = getCountryNames();
  assert.equal(DEFAULT_COUNTRY_NAME, 'India');
  assert.equal(countries[0], 'India');

  const indiaStates = getStatesForCountry('India');
  assert.equal(indiaStates.length, 36);
  assert.equal(indiaStates.includes('Gujarat'), true);
  assert.equal(indiaStates.includes('Maharashtra'), true);

  const gujaratCities = getCitiesForState('India', 'Gujarat');
  assert.equal(gujaratCities.includes('Surat'), true);
  assert.equal(gujaratCities.includes('Mumbai'), false);

  const usStates = getStatesForCountry('United States');
  assert.equal(usStates.includes('Texas'), true);
  assert.equal(usStates.includes('Gujarat'), false);
  assert.deepEqual(getCitiesForState('United States', 'Gujarat'), []);

  assert.equal(getDialCodeForCountry('India'), '+91');
  assert.equal(getDialCodeForCountry('United States'), '+1');
  assert.equal(getDialCodeForCountry('United Arab Emirates'), '+971');

  assert.equal(formatGymLocation('Surat', 'Gujarat', 'India'), 'Surat, Gujarat');
  assert.equal(
    formatGymLocation('Austin', 'Texas', 'United States'),
    'Austin, Texas, United States',
  );

  assert.deepEqual(parseGymLocation('Surat, Gujarat'), {
    country: 'India',
    state: 'Gujarat',
    city: 'Surat',
  });
  assert.deepEqual(parseGymLocation('Austin, Texas, United States'), {
    country: 'United States',
    state: 'Texas',
    city: 'Austin',
  });
  assert.deepEqual(parseGymLocation('Bengaluru'), {
    country: 'India',
    state: 'Karnataka',
    city: 'Bengaluru',
  });
  assert.deepEqual(parseGymLocation(''), {
    country: 'India',
    state: '',
    city: '',
  });
});

test('Excel & CSV member import parses dates, auto-maps columns, detects duplicates, and round-trips xlsx', async () => {
  assert.deepEqual(parseSpreadsheetDate('15/08/2025'), { ok: true, iso: '2025-08-15' });
  assert.deepEqual(parseSpreadsheetDate('2026-12-03'), { ok: true, iso: '2026-12-03' });
  assert.deepEqual(parseSpreadsheetDate(45658), { ok: true, iso: '2025-01-01' });
  assert.deepEqual(parseSpreadsheetDate('3-Dec-2026'), { ok: true, iso: '2026-12-03' });

  const samplePlans = [
    {
      id: 'plan-1',
      gym_id: 'gym-1',
      name: 'Monthly Unlimited',
      duration_days: 30,
      price_paise: 150000,
      description: 'Gym access',
      active: true,
    },
  ];

  const templateBlob = await buildSampleMembersTemplateBlob({
    plans: samplePlans,
    includePlanColumns: true,
    includePaymentColumns: true,
    todayIst: '2026-12-03',
  });

  const sheets = await parseSpreadsheetFile(templateBlob, 'gym-members-template.xlsx');
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].name, 'Members');
  assert.equal(sheets[0].rows.length, 2);

  const mapping = detectColumnMapping(sheets[0].headers);
  assert.equal(mapping.full_name, 0);
  assert.equal(mapping.phone, 1);
  assert.equal(mapping.plan_name, 7);
  assert.equal(mapping.amount_paid, 9);

  const preview = buildMemberImportPreview({
    rows: sheets[0].rows,
    mapping,
    existingPhones: new Set(['9822011223']),
    plans: samplePlans,
    allowPlanAssignment: true,
    allowPaymentRecording: true,
    todayIst: '2026-12-03',
  });

  assert.equal(preview.length, 2);
  assert.equal(preview[0].status, 'ready');
  assert.equal(preview[0].matchedPlan?.id, 'plan-1');
  assert.equal(preview[0].initialPayment?.amount_paise, 150000);
  assert.equal(preview[0].initialPayment?.method, 'upi');
  assert.equal(preview[1].status, 'duplicate_existing');

  const csvRows = parseCsvToRows(
    '\uFEFFMember Name,WhatsApp,DOB,Plan,Paid\n"Patel, Rohan",+1 415 555 0199,14-05-1995,Monthly Unlimited,1500\n"Rohan Copy",4155550199,,,\n',
  );
  const csvHeaders = csvRows[0].map((cell) => String(cell ?? ''));
  const csvMapping = detectColumnMapping(csvHeaders);
  const csvPreview = buildMemberImportPreview({
    rows: csvRows.slice(1).map((cells, idx) => ({ rowNumber: idx + 2, cells })),
    mapping: csvMapping,
    existingPhones: new Set(),
    plans: samplePlans,
    allowPlanAssignment: false,
    allowPaymentRecording: false,
    todayIst: '2026-12-03',
  });

  assert.equal(csvPreview[0].status, 'ready');
  assert.equal(csvPreview[0].full_name, 'Patel, Rohan');
  assert.equal(csvPreview[0].phone, '4155550199');
  assert.equal(csvPreview[0].phone_country_code, '+1');
  assert.equal(csvPreview[0].date_of_birth, '1995-05-14');
  assert.equal(csvPreview[0].matchedPlan, null);
  assert.equal(csvPreview[1].status, 'duplicate_file');
});

test('User website router isolates public/auth/desk routes and omits admin paths', () => {
  assert.deepEqual(parseAppLocation('/'), { area: 'public', section: 'home' });
  assert.deepEqual(parseAppLocation('/features'), { area: 'public', section: 'features' });
  assert.deepEqual(parseAppLocation('/screenshots'), { area: 'public', section: 'screenshots' });
  assert.deepEqual(parseAppLocation('/preview'), { area: 'public', section: 'screenshots' });
  assert.deepEqual(parseAppLocation('/pricing'), { area: 'public', section: 'pricing' });
  assert.deepEqual(parseAppLocation('/about'), { area: 'public', section: 'about' });
  assert.deepEqual(parseAppLocation('/contact'), { area: 'public', section: 'contact' });
  assert.deepEqual(parseAppLocation('/login'), { area: 'login' });
  assert.deepEqual(parseAppLocation('/register'), { area: 'register' });
  assert.deepEqual(parseAppLocation('/forgot-password'), { area: 'forgot-password' });
  assert.deepEqual(parseAppLocation('/reset-password'), { area: 'forgot-password' });
  assert.deepEqual(parseAppLocation('/setup'), { area: 'setup' });
  assert.deepEqual(parseAppLocation('/desk'), { area: 'desk' });
  // Admin routes are completely absent from the user website router.
  assert.deepEqual(parseAppLocation('/super-admin'), { area: 'public', section: 'home' });
});

test('Standalone Platform Admin router supports both dedicated root and /platform-admin subpath', () => {
  assert.deepEqual(parsePlatformAdminLocation('/'), { basePath: '', section: 'overview' });
  assert.deepEqual(parsePlatformAdminLocation('/forgot-password'), {
    basePath: '',
    section: 'forgot-password',
  });
  assert.deepEqual(parsePlatformAdminLocation('/reset-password'), {
    basePath: '',
    section: 'forgot-password',
  });
  assert.deepEqual(parsePlatformAdminLocation('/gyms'), { basePath: '', section: 'gyms' });
  assert.deepEqual(parsePlatformAdminLocation('/gyms/gym-abc-123'), {
    basePath: '',
    section: 'gym-detail',
    gymId: 'gym-abc-123',
  });
  assert.equal(buildPlatformAdminPath('gym-detail', 'gym-abc-123'), '/gyms/gym-abc-123');
  assert.equal(buildPlatformAdminPath('audit-logs'), '/audit-logs');
  assert.equal(buildPlatformAdminPath('forgot-password'), '/forgot-password');

  assert.deepEqual(parsePlatformAdminLocation('/platform-admin'), {
    basePath: '/platform-admin',
    section: 'overview',
  });
  assert.deepEqual(parsePlatformAdminLocation('/platform-admin/forgot-password'), {
    basePath: '/platform-admin',
    section: 'forgot-password',
  });
  assert.deepEqual(parsePlatformAdminLocation('/platform-admin/gyms/gym-abc-123'), {
    basePath: '/platform-admin',
    section: 'gym-detail',
    gymId: 'gym-abc-123',
  });
  assert.equal(
    buildPlatformAdminPath('gym-detail', 'gym-abc-123', '/platform-admin'),
    '/platform-admin/gyms/gym-abc-123',
  );
  assert.equal(
    buildPlatformAdminPath('forgot-password', undefined, '/platform-admin'),
    '/platform-admin/forgot-password',
  );
  assert.equal(
    buildPlatformAdminPath('overview', undefined, '/platform-admin'),
    '/platform-admin',
  );
});

test('SaaS platform KPIs, MRR/ARR, plan distribution, and billing CSV serialization compute cleanly', () => {
  const plans = [
    {
      id: 'p-free',
      slug: 'free',
      name: 'Free',
      tagline: '',
      monthly_price_paise: 0,
      yearly_price_paise: 0,
      trial_days: 0,
      max_members: 50,
      max_trainers: 1,
      max_branches: 1,
      features: [],
      highlighted: false,
      sort_order: 1,
      active: true,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'p-pro',
      slug: 'pro',
      name: 'Pro',
      tagline: '',
      monthly_price_paise: 300000,
      yearly_price_paise: 3000000,
      trial_days: 14,
      max_members: null,
      max_trainers: 20,
      max_branches: 3,
      features: [],
      highlighted: true,
      sort_order: 2,
      active: true,
      created_at: '',
      updated_at: '',
    },
  ];
  const gyms = [
    {
      id: 'g1',
      name: 'Iron Club',
      city: 'Surat',
      phone: '9822011223',
      phone_country_code: '+91',
      account_status: 'active' as const,
      subscription_plan_id: 'p-pro',
      plan_name: 'Pro',
      plan_slug: 'pro',
      plan_monthly_paise: 300000,
      plan_yearly_paise: 3000000,
      subscription_status: 'active' as const,
      billing_cycle: 'monthly' as const,
      trial_ends_at: null,
      subscription_renews_at: null,
      created_at: '2026-12-01T00:00:00Z',
      owner_user_id: 'u1',
      owner_name: 'Deep',
      owner_email: 'deep@iron.in',
      member_count: 120,
      active_member_count: 100,
      staff_count: 3,
    },
    {
      id: 'g2',
      name: 'Paused Studio',
      city: 'Pune',
      phone: '9811122233',
      phone_country_code: '+91',
      account_status: 'suspended' as const,
      subscription_plan_id: 'p-free',
      plan_name: 'Free',
      plan_slug: 'free',
      plan_monthly_paise: 0,
      plan_yearly_paise: 0,
      subscription_status: 'cancelled' as const,
      billing_cycle: 'monthly' as const,
      trial_ends_at: null,
      subscription_renews_at: null,
      created_at: '2026-12-02T00:00:00Z',
      owner_user_id: 'u2',
      owner_name: 'Raj',
      owner_email: 'raj@paused.in',
      member_count: 25,
      active_member_count: 0,
      staff_count: 1,
    },
  ];
  const transactions = [
    {
      id: 'tx1',
      gym_id: 'g1',
      gym_name: 'Iron Club',
      plan_id: 'p-pro',
      plan_name: 'Pro',
      transaction_ref: 'TXN-001',
      invoice_number: 'INV-001',
      amount_paise: 300000,
      billing_cycle: 'monthly' as const,
      payment_method: 'manual_upi',
      status: 'succeeded' as const,
      is_gateway_verified: false,
      notes: 'UPI UTR 1234',
      paid_at: '2026-12-02T10:00:00Z',
      created_at: '2026-12-02T10:00:00Z',
    },
    {
      id: 'tx2',
      gym_id: 'g2',
      gym_name: 'Paused Studio',
      plan_id: 'p-pro',
      plan_name: 'Pro',
      transaction_ref: 'TXN-002',
      invoice_number: 'INV-002',
      amount_paise: 300000,
      billing_cycle: 'monthly' as const,
      payment_method: 'manual_upi',
      status: 'pending' as const,
      is_gateway_verified: false,
      notes: '',
      paid_at: '2026-12-03T10:00:00Z',
      created_at: '2026-12-03T10:00:00Z',
    },
  ];

  const snap = {
    gyms,
    plans,
    transactions,
    gym_users: [],
    platform_admins: [],
    tickets: [],
    notifications: [],
    audit_logs: [],
    settings: {
      id: 1,
      platform_name: 'GYM OS',
      support_email: 'support@gymos.in',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      default_trial_days: 14,
      grace_period_days: 7,
      auto_renew_enabled: true,
      enforce_strong_passwords: true,
      session_timeout_minutes: 480,
      require_admin_2fa: false,
      maintenance_mode: false,
      platform_status: 'operational' as const,
      app_version: '1.0.0',
      updated_at: '',
    },
  };

  const kpis = computeSaasOverviewKpis(snap);
  assert.equal(kpis.totalGyms, 2);
  assert.equal(kpis.activeGyms, 1);
  assert.equal(kpis.suspendedGyms, 1);
  assert.equal(kpis.totalMembers, 145);
  assert.equal(kpis.mrrPaise, 300000);
  assert.equal(kpis.arrPaise, 3600000);
  assert.equal(kpis.totalRevenuePaise, 300000);
  assert.equal(kpis.pendingPaymentsPaise, 300000);

  const dist = buildPlanDistribution(gyms, plans);
  assert.equal(dist[0].count, 1);
  assert.equal(dist[1].count, 1);

  const series = buildMonthlyTrendSeries(gyms, transactions, 2, new Date('2026-12-15T00:00:00Z'));
  assert.equal(series.length, 2);
  assert.equal(series[1].newGyms, 2);
  assert.equal(series[1].revenuePaise, 300000);

  const csv = serializeTransactionsCsv(transactions);
  assert.ok(csv.includes('TXN-001'));
  assert.ok(csv.includes('Manual / Offline'));

  assert.equal(formatPlatformLabel('super_admin'), 'Super Admin');
  assert.equal(formatPlatformLabel('past_due'), 'Past Due');
  assert.equal(formatPlatformLabel('manual_upi'), 'Manual UPI');
  assert.equal(formatPlatformLabel('create_gym_plan'), 'Create Gym Plan');
});
