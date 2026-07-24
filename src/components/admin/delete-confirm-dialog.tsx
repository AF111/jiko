import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { m } from "#/paraglide/messages";

export function DeleteConfirmDialog({
	open,
	entityName,
	title,
	description,
	pending,
	onCancel,
	onConfirm,
}: {
	open: boolean;
	entityName: string;
	title: string;
	description: string;
	pending?: boolean;
	onCancel: () => void;
	onConfirm: () => Promise<void>;
}) {
	const [confirmation, setConfirmation] = useState("");
	if (!open) return null;
	const matches = confirmation === entityName;
	return (
		<div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4">
			<div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
				<div className="flex items-start gap-3">
					<span className="grid size-10 place-items-center rounded-xl bg-red-50 text-red-600"><Trash2 size={18} /></span>
					<div className="flex-1"><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm leading-6 text-neutral-500">{description}</p></div>
					<button type="button" onClick={onCancel} className="grid size-8 place-items-center rounded-lg hover:bg-neutral-100"><X size={16} /></button>
				</div>
				<label className="mt-5 block text-sm font-semibold">
					{m.type_to_confirm({ name: entityName })}
					<input autoFocus value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-2 h-11 w-full rounded-lg border px-3 outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100" />
				</label>
				<div className="mt-5 flex justify-end gap-2">
					<button type="button" onClick={onCancel} className="h-10 rounded-lg border px-4 text-sm font-bold">{m.cancel()}</button>
					<button type="button" disabled={!matches || pending} onClick={onConfirm} className="h-10 rounded-lg bg-red-600 px-4 text-sm font-bold text-white disabled:opacity-40">{pending ? m.deleting() : m.delete_permanently()}</button>
				</div>
			</div>
		</div>
	);
}
