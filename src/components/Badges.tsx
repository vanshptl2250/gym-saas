import type { PaymentStatusBadge, ValidityBadge } from '../types/domain';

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
          Active{typeof daysRemaining === 'number' ? ` (${daysRemaining}d left)` : ''}
        </span>
      );
    case 'expiring_soon':
      return (
        <span className="badge badge-warning">
          {daysRemaining === 0
            ? 'Expires today'
            : typeof daysRemaining === 'number'
              ? `Expiring in ${daysRemaining}d`
              : 'Expiring soon'}
        </span>
      );
    case 'upcoming':
      return <span className="badge badge-info">Upcoming</span>;
    case 'expired':
      return <span className="badge badge-danger">Expired</span>;
    case 'none':
    default:
      return <span className="badge badge-neutral">No plan</span>;
  }
}

export function PaymentStatusPill({ status }: { status: PaymentStatusBadge }) {
  switch (status) {
    case 'paid':
      return <span className="badge badge-success">Paid</span>;
    case 'partial':
      return <span className="badge badge-warning">Part-paid</span>;
    case 'unpaid':
      return <span className="badge badge-danger">Unpaid</span>;
    case 'no_plan':
    default:
      return <span className="badge badge-neutral">No charges</span>;
  }
}
