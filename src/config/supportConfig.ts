export interface SupportChannel {
  id: string;
  label: string;
  value: string;
  href?: string;
  note: string;
}

export interface FormulaDetail {
  id: string;
  title: string;
  formula: string;
  example: string;
}

export const SUPPORT_CONTACT_CONFIG = {
  isExamplePlaceholder: true,
  bannerNote:
    'Example contact & formula details are shown below — share your final support details anytime to replace these placeholders.',
  channels: [
    {
      id: 'phone',
      label: 'Support Helpline (Example)',
      value: '+91 98765 43210',
      href: 'tel:+919876543210',
      note: 'Mon–Sat, 7:00 AM – 9:00 PM IST',
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp Desk (Example)',
      value: '+91 98765 43210',
      href: 'https://wa.me/919876543210',
      note: 'Quick reception queries, receipt fixes & staff setup',
    },
    {
      id: 'email',
      label: 'Support Email (Example)',
      value: 'support@gymos-example.in',
      href: 'mailto:support@gymos-example.in',
      note: 'Account escalation & branch onboarding',
    },
    {
      id: 'office',
      label: 'Support Center (Example)',
      value: 'Sector 18 Fitness Hub, Example City',
      note: 'Walk-in / remote desk assistance • IST (Asia/Kolkata)',
    },
  ] satisfies SupportChannel[],
  formulas: [
    {
      id: 'validity',
      title: 'Membership Validity Dates (IST)',
      formula: 'End Date = Start Date + (Duration Days − 1)',
      example:
        'A 30-day plan starting 01 Dec 2026 runs through 30 Dec 2026 inclusive. Renewing before expiry starts on Existing End Date + 1 Day.',
    },
    {
      id: 'dues',
      title: 'Outstanding Member Dues (INR)',
      formula: 'Due Balance = Active Plan Fees − (Net Payments − Audit Reversals)',
      example:
        '₹2,500 plan fee with ₹1,500 collected shows ₹1,000 due cleanly until cleared or reversed by an owner.',
    },
    {
      id: 'attendance',
      title: 'Daily Attendance Rule (1 Check-in / Day)',
      formula: 'Allowed = 1 check-in per member per calendar date (IST)',
      example:
        'Duplicate scans on the same date are blocked, while missed previous days can be marked by selecting the past IST date.',
    },
  ] satisfies FormulaDetail[],
};
