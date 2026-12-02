import type { PaymentEntryType, PaymentStatusBadge, ValidityBadge } from '../types/domain';

export function LedgerEntryTypeBadge({
  entryType,
  isReversed,
}: {
  entryType: PaymentEntryType;
  isReversed?: boolean;
}) {
  if (entryType === 'reversal') {
    return (
      <span className="badge badge-danger">
        <span className="badge-dot" aria-hidden="true" />
        Audit Reversal
      </span>
    );
  }
  if (isReversed) {
    return (
      <span className="badge badge-neutral">
        <span className="badge-dot" aria-hidden="true" />
        Reversed
      </span>
    );
  }
  return (
    <span className="badge badge-info">
      <span className="badge-dot" aria-hidden="true" />
      Manual Entry
    </span>
  );
}

export function ValidityStatusBadge({
  validity,
  daysRemaining,
}: {
  validity: ValidityBadge;
  daysRemaining?: number | null;
}) {
  switch (validity) {
    case 'active':
      return (
        <span className="badge badge-success">
          <span className="badge-dot" aria-hidden="true" />
          Active{typeof daysRemaining === 'number' ? ` (${daysRemaining}d left)` : ''}
        </span>
      );
    case 'expiring_soon':
      return (
        <span className="badge badge-warning">
          <span className="badge-dot" aria-hidden="true" />
          {daysRemaining === 0
            ? 'Expires today'
            : typeof daysRemaining === 'number'
              ? `Expiring in ${daysRemaining}d`
              : 'Expiring soon'}
        </span>
      );
    case 'upcoming':
      return (
        <span className="badge badge-info">
          <span className="badge-dot" aria-hidden="true" />
          Upcoming
        </span>
      );
    case 'expired':
      return (
        <span className="badge badge-danger">
          <span className="badge-dot" aria-hidden="true" />
          Expired
        </span>
      );
    case 'none':
    default:
      return (
        <span className="badge badge-neutral">
          <span className="badge-dot" aria-hidden="true" />
          No plan
        </span>
      );
  }
}

export function PaymentStatusPill({ status }: { status: PaymentStatusBadge }) {
  switch (status) {
    case 'paid':
      return (
        <span className="badge badge-success">
          <span className="badge-dot" aria-hidden="true" />
          Paid
        </span>
      );
    case 'partial':
      return (
        <span className="badge badge-warning">
          <span className="badge-dot" aria-hidden="true" />
          Part-paid
        </span>
      );
    case 'unpaid':
      return (
        <span className="badge badge-danger">
          <span className="badge-dot" aria-hidden="true" />
          Unpaid
        </span>
      );
    case 'no_plan':
    default:
      return (
        <span className="badge badge-neutral">
          <span className="badge-dot" aria-hidden="true" />
          No charges
        </span>
      );
  }
}
