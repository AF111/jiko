import { m } from '#/paraglide/messages';

export function paymentStatusLabel(status: string) {
	switch (status) {
		case 'unpaid':
			return m.unpaid();
		case 'awaiting_payment':
			return m.awaiting_payment();
		case 'paid':
			return m.paid();
		case 'partially_refunded':
			return m.partially_refunded();
		case 'refunded':
			return m.refunded();
		default:
			return status;
	}
}
