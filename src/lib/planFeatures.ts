import type { GymPlanLimits } from '../types/domain';

export interface PlanFeatureEntitlements {
  qrAttendance: boolean;
  customLogo: boolean;
  whatsappBroadcast: boolean;
  reports: boolean;
  excelImport: boolean;
  multiBranch: boolean;
}

export function getPlanTierEntitlements(planSlug?: string | null): PlanFeatureEntitlements {
  const slug = (planSlug ?? '').trim().toLowerCase();
  const isEnterprise = slug === 'enterprise';
  const isProOrAbove = slug === 'pro' || isEnterprise;
  const isBasicOrAbove = isProOrAbove || slug === 'basic';

  return {
    qrAttendance: isProOrAbove,
    customLogo: isProOrAbove,
    whatsappBroadcast: isEnterprise,
    reports: isBasicOrAbove,
    excelImport: isBasicOrAbove,
    multiBranch: isEnterprise,
  };
}

export function resolveGymEntitlements(limits: GymPlanLimits | null): PlanFeatureEntitlements {
  if (!limits) {
    // Allow UI while initial limit fetch is pending; DB triggers enforce hard caps.
    return {
      qrAttendance: true,
      customLogo: true,
      whatsappBroadcast: true,
      reports: true,
      excelImport: true,
      multiBranch: true,
    };
  }
  const bySlug = getPlanTierEntitlements(limits.plan_slug);
  return {
    qrAttendance:
      typeof limits.qr_attendance_enabled === 'boolean'
        ? limits.qr_attendance_enabled
        : bySlug.qrAttendance,
    customLogo:
      typeof limits.custom_logo_enabled === 'boolean'
        ? limits.custom_logo_enabled
        : bySlug.customLogo,
    whatsappBroadcast:
      typeof limits.whatsapp_broadcast_enabled === 'boolean'
        ? limits.whatsapp_broadcast_enabled
        : bySlug.whatsappBroadcast,
    reports:
      typeof limits.reports_enabled === 'boolean' ? limits.reports_enabled : bySlug.reports,
    excelImport:
      typeof limits.excel_import_enabled === 'boolean'
        ? limits.excel_import_enabled
        : bySlug.excelImport,
    multiBranch:
      typeof limits.branches_enabled === 'boolean'
        ? limits.branches_enabled
        : bySlug.multiBranch && !limits.is_child_branch,
  };
}
