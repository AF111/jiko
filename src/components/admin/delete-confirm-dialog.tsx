import { Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '#/components/admin/admin-ui';
import { m } from '#/paraglide/messages';

export function DeleteConfirmDialog({
	open,
	entityName,
	title,
	description,
	pending,
	error,
	confirmLabel,
	pendingLabel,
	icon,
	onCancel,
	onConfirm,
}: {
	open: boolean;
	entityName: string;
	title: string;
	description: string;
	pending?: boolean;
	error?: string;
	confirmLabel?: string;
	pendingLabel?: string;
	icon?: React.ReactNode;
	onCancel: () => void;
	onConfirm: () => Promise<void>;
}) {
	const [confirmation, setConfirmation] = useState('');
	if (!open) return null;
	const matches = confirmation === entityName;
	return (
		<div className="fixed inset-0 z-50 grid place-items-center bg-overlay p-4">
			<div
				role="dialog"
				aria-modal="true"
				className="ui-card w-full max-w-md p-6 shadow-2xl"
			>
				<div className="flex items-start gap-3">
					<span className="grid size-10 place-items-center rounded-ui bg-danger-tint text-accent">
						{icon ?? <Trash2 size={18} />}
					</span>
					<div className="flex-1">
						<h2 className="font-bold">{title}</h2>
						<p className="mt-1 text-sm leading-6 text-muted">{description}</p>
					</div>
					<button
						type="button"
						onClick={onCancel}
						className="ui-icon-button size-8 border-0"
					>
						<X size={16} />
					</button>
				</div>
				<label className="mt-5 block text-sm font-semibold">
					{m.type_to_confirm({ name: entityName })}
					<input
						autoFocus
						value={confirmation}
						onChange={(event) => setConfirmation(event.target.value)}
						className="ui-control mt-2"
					/>
				</label>
				<p
					role={error ? 'alert' : undefined}
					className="mt-2 min-h-5 text-sm font-semibold text-accent"
				>
					{error}
				</p>
				<div className="mt-5 flex justify-end gap-2">
					<Button type="button" disabled={pending} onClick={onCancel}>
						{m.cancel()}
					</Button>
					<Button
						type="button"
						disabled={!matches || pending}
						onClick={() => void onConfirm()}
						variant="danger"
					>
						{pending
							? (pendingLabel ?? m.deleting())
							: (confirmLabel ?? m.delete_permanently())}
					</Button>
				</div>
			</div>
		</div>
	);
}
