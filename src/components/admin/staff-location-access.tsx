import { Check, MapPin } from 'lucide-react';
import { useId } from 'react';
import { Switch } from '#/components/admin/admin-ui';
import { m } from '#/paraglide/messages';

export type StaffLocationOption = {
	id: string;
	name: string;
	isPrimary: boolean;
};

export function StaffLocationAccess({
	branches,
	allBranches,
	branchIds,
	disabled = false,
	error,
	onAllBranchesChange,
	onBranchIdsChange,
}: {
	branches: StaffLocationOption[];
	allBranches: boolean;
	branchIds: string[];
	disabled?: boolean;
	error?: string;
	onAllBranchesChange: (value: boolean) => void;
	onBranchIdsChange: (value: string[]) => void;
}) {
	const feedbackId = useId();
	const toggleBranch = (branchId: string) => {
		if (branchIds.includes(branchId))
			onBranchIdsChange(branchIds.filter((id) => id !== branchId));
		else onBranchIdsChange([...branchIds, branchId]);
	};

	return (
		<div
			tabIndex={error ? -1 : undefined}
			aria-invalid={Boolean(error)}
			aria-describedby={feedbackId}
			className={`rounded-ui border bg-surface-muted p-4 outline-none focus:ring-2 focus:ring-brand/30 ${
				error ? 'border-accent' : 'border-ui-border'
			}`}
		>
			<div className="flex items-start justify-between gap-4">
				<div>
					<p className="text-sm font-bold">{m.location_access()}</p>
					<p className="mt-1 text-xs text-muted">{m.location_access_hint()}</p>
				</div>
				<Switch
					label={m.location_access()}
					checked={allBranches}
					disabled={disabled}
					onCheckedChange={onAllBranchesChange}
				/>
			</div>
			<div className="mt-4 rounded-ui bg-surface p-3">
				<p className="text-sm font-bold">{m.all_locations()}</p>
				<p className="mt-1 text-xs text-muted">{m.all_locations_hint()}</p>
			</div>
			{!allBranches && (
				<div className="mt-4 grid gap-2 sm:grid-cols-2">
					{branches.map((branch) => {
						const selected = branchIds.includes(branch.id);
						return (
							<button
								key={branch.id}
								type="button"
								disabled={disabled}
								aria-pressed={selected}
								onClick={() => toggleBranch(branch.id)}
								className={`flex min-h-14 items-center gap-3 rounded-ui border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
									selected
										? 'border-brand bg-info-tint text-brand'
										: 'border-ui-border bg-surface text-muted hover:border-ui-border-strong'
								}`}
							>
								<span className="grid size-8 shrink-0 place-items-center rounded-ui bg-surface-muted">
									<MapPin size={14} />
								</span>
								<span className="min-w-0 flex-1">
									<span className="block truncate text-sm font-bold">
										{branch.name}
									</span>
									{branch.isPrimary && (
										<span className="text-xs font-semibold uppercase tracking-wide text-muted">
											{m.primary()}
										</span>
									)}
								</span>
								{selected && <Check size={16} />}
							</button>
						);
					})}
				</div>
			)}
			<p
				id={feedbackId}
				role={error ? 'alert' : undefined}
				aria-live={error ? 'polite' : undefined}
				data-error={Boolean(error)}
				className="ui-field-feedback"
			>
				{error || '\u00A0'}
			</p>
		</div>
	);
}
