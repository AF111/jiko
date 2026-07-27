import { Check } from 'lucide-react';
import { type LocalizedText, localizedText } from '#/lib/localized-text';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

type RefundLine = {
	id: string;
	itemName: LocalizedText;
	quantity: number;
	refundedQuantity: number;
};

type RefundLineAllocation = {
	lineId: string;
	refundableAmount: number;
};

export function RefundItemSelector({
	lines,
	allocations,
	selectedIds,
	disabled = false,
	onChange,
}: {
	lines: RefundLine[];
	allocations: RefundLineAllocation[];
	selectedIds: string[];
	disabled?: boolean;
	onChange: (ids: string[]) => void;
}) {
	const selected = new Set(selectedIds);
	const values = new Map(
		allocations.map((allocation) => [
			allocation.lineId,
			allocation.refundableAmount,
		]),
	);
	const selectableIds = lines
		.filter((line) => Math.max(0, line.quantity - line.refundedQuantity) > 0)
		.map((line) => line.id);
	const allSelected =
		selectableIds.length > 0 &&
		selectableIds.every((lineId) => selected.has(lineId));
	const locale = getLocale() === 'so' ? 'so' : 'en';

	const toggle = (lineId: string, checked: boolean) => {
		const next = new Set(selected);
		if (checked) next.add(lineId);
		else next.delete(lineId);
		onChange([...next]);
	};

	return (
		<fieldset disabled={disabled} className="space-y-2">
			<label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-ui border border-ui-border bg-surface-muted px-3 py-2 transition hover:border-ui-border-strong">
				<input
					type="checkbox"
					checked={allSelected}
					onChange={(event) =>
						onChange(event.target.checked ? selectableIds : [])
					}
					disabled={!selectableIds.length || disabled}
					className="peer sr-only"
				/>
				<SelectionBox checked={allSelected} />
				<span className="min-w-0 flex-1 text-sm font-black text-foreground">
					{m.select_all_items()}
				</span>
				<span className="rounded-ui bg-surface px-2 py-1 text-xs font-bold text-muted">
					{selectedIds.length}/{selectableIds.length}
				</span>
			</label>

			{lines.map((line) => {
				const available = Math.max(
					0,
					line.quantity - Math.min(line.quantity, line.refundedQuantity),
				);
				const refundableAmount = values.get(line.id) ?? 0;
				const selectable = available > 0;
				const checked = selectable && selected.has(line.id);
				return (
					<label
						key={line.id}
						className={`flex min-h-16 items-center gap-3 rounded-ui border p-3 transition ${
							selectable
								? 'cursor-pointer border-ui-border bg-surface hover:border-ui-border-strong'
								: 'cursor-not-allowed border-ui-border bg-surface-muted opacity-60'
						}`}
					>
						<input
							type="checkbox"
							checked={checked}
							onChange={(event) => toggle(line.id, event.target.checked)}
							disabled={!selectable || disabled}
							className="peer sr-only"
						/>
						<SelectionBox checked={checked} />
						<span className="min-w-0 flex-1">
							<span className="block truncate text-sm font-bold text-foreground">
								{localizedText(line.itemName, locale)}
							</span>
							<span className="mt-1 block text-xs text-muted">
								{available}× {m.refundable().toLowerCase()} ·{' '}
								{refundableAmount > 0
									? `$${(refundableAmount / 100).toFixed(2)}`
									: m.record_only_refund()}
								{line.refundedQuantity > 0
									? ` · ${m.already_refunded({
											quantity: Math.min(line.quantity, line.refundedQuantity),
										})}`
									: ''}
							</span>
						</span>
					</label>
				);
			})}
		</fieldset>
	);
}

function SelectionBox({ checked }: { checked: boolean }) {
	return (
		<span
			aria-hidden="true"
			className={`grid size-5 shrink-0 place-items-center rounded-ui border transition ${
				checked
					? 'border-brand bg-brand text-white'
					: 'border-ui-border-strong bg-surface text-transparent'
			}`}
		>
			<Check size={13} strokeWidth={3} />
		</span>
	);
}
