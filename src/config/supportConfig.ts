export interface SupportChannel {
  id: string;
  label: string;
  value: string;
  href?: string;
  note: string;
}

export interface DeskTip {
  id: string;
  title: string;
  summary: string;
}

export const SUPPORT_CONTACT_CONFIG = {
  channels: [
    {
      id: 'email',
      label: 'Email Support',
      value: 'support@gymos.in',
      href: 'mailto:support@gymos.in',
      note: 'Account help, billing questions & gym setup',
    },
    {
      id: 'hours',
      label: 'Support Hours',
      value: 'Mon – Sat, 9:00 AM – 7:00 PM',
      note: 'Standard response within business hours',
    },
  ] satisfies SupportChannel[],
  tips: [
    {
      id: 'lookup',
      title: 'Quick member lookup',
      summary: 'Press Ctrl+K from anywhere in the desk to find a member by name, ID, or phone.',
    },
    {
      id: 'qr',
      title: 'Doorway QR check-in',
      summary: 'Open Attendance and click Reception QR Code to print your branch check-in poster.',
    },
    {
      id: 'staff',
      title: 'Staff password resets',
      summary: 'Gym owners can reset reception or trainer passwords directly in Staff Management.',
    },
  ] satisfies DeskTip[],
};
