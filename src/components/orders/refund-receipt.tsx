import { Check, Printer, RotateCcw, X } from 'lucide-react';
import { orderQueueReference } from '#/lib/business-rules';
import { m } from '#/paraglide/messages';

export type RefundReceiptData = {
	restaurantName: string;
	branchName: string;
	orderReference: string;
	orderNumber: number;
	orderAlias?: string | null;
	refund: {
		id: string;
		amount: number;
		destination: 'original' | 'customer_credit';
		createdAt: Date | string;
		cashierName: string;
	};
	lines: Array<{
		id: string;
		name: string;
		quantity: number;
		amount: number;
	}>;
};

export function RefundReceiptDialog({
	data,
	onClose,
}: {
	data: RefundReceiptData;
	onClose: () => void;
}) {
	return (
		<>
			<div className="fixed inset-0 z-70 grid place-items-center bg-overlay p-4 print:hidden">
				<div className="ui-card max-h-dvh w-full max-w-md overflow-y-auto p-5 text-foreground shadow-2xl">
					<div className="mb-4 flex items-center justify-between">
						<div className="flex items-center gap-3">
							<span className="grid size-10 place-items-center rounded-ui bg-info-tint text-brand">
								<RotateCcw size={18} />
							</span>
							<div>
								<h2 className="font-black">{m.refund_receipt()}</h2>
								<p className="text-xs text-muted">{data.orderReference}</p>
							</div>
						</div>
						<button
							type="button"
							onClick={onClose}
							className="ui-icon-button size-9"
						>
							<X size={16} />
						</button>
					</div>
					<div className="rounded-ui border border-success/30 bg-success-tint p-3 text-center text-sm font-bold text-success">
						<Check className="mr-2 inline" size={16} />
						{m.refund_processed()}
					</div>
					<div className="mt-4 overflow-hidden rounded-ui border border-ui-border-strong bg-surface-muted p-4">
						<RefundReceiptContent data={data} />
					</div>
					<div className="mt-4 grid grid-cols-2 gap-2">
						<button
							type="button"
							onClick={onClose}
							className="ui-button ui-button--secondary"
						>
							{m.close()}
						</button>
						<button
							type="button"
							onClick={() => window.print()}
							className="ui-button ui-button--primary"
						>
							<Printer size={16} /> {m.print()}
						</button>
					</div>
				</div>
			</div>
			<div className="pos-print-only hidden print:block">
				<RefundReceiptContent data={data} />
			</div>
		</>
	);
}

export function RefundReceiptContent({ data }: { data: RefundReceiptData }) {
	return (
		<div className="receipt-paper mx-auto max-w-sm rounded-ui border border-neutral-200 p-4 text-sm shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
			<div className="text-center">
				<h2 className="text-xl font-black">{data.restaurantName}</h2>
				<p>{data.branchName}</p>
				<p className="mt-3 text-base font-black uppercase">
					{m.refund_receipt()}
				</p>
				<p className="mt-2 break-all font-mono text-2xl font-black tracking-tight">
					{orderQueueReference(data.orderReference, '')}
				</p>
				<p className="mt-0.5 break-all font-mono text-[10px] font-bold tracking-wide text-neutral-500">
					{data.orderReference}
				</p>
				{data.orderAlias?.trim() && (
					<p className="mt-1 text-xs font-bold">{data.orderAlias.trim()}</p>
				)}
			</div>
			<div className="my-4 border-y border-dashed py-3">
				{data.lines.length ? (
					data.lines.map((line) => (
						<div key={line.id} className="mb-2 flex justify-between gap-3">
							<span>
								{line.quantity} × {line.name}
							</span>
							<span>-${(line.amount / 100).toFixed(2)}</span>
						</div>
					))
				) : (
					<div className="flex justify-between gap-3">
						<span>{m.order_refund()}</span>
						<span>-${(data.refund.amount / 100).toFixed(2)}</span>
					</div>
				)}
			</div>
			<div className="space-y-1">
				<div className="flex justify-between text-lg font-black">
					<span>{m.refund_total()}</span>
					<span>-${(data.refund.amount / 100).toFixed(2)}</span>
				</div>
				<div className="flex justify-between text-xs">
					<span>{m.refund_destination()}</span>
					<span>
						{data.refund.destination === 'customer_credit'
							? m.customer_credit()
							: m.original_payment()}
					</span>
				</div>
			</div>
			<div className="mt-4 border-t border-dashed pt-3 text-center text-[10px]">
				<p>{new Date(data.refund.createdAt).toLocaleString()}</p>
				<p>{data.refund.cashierName}</p>
				<p className="mt-1 font-mono">
					R-{data.refund.id.slice(-8).toUpperCase()}
				</p>
			</div>
		</div>
	);
}
