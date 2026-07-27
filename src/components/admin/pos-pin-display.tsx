import { Check, Copy, Eye, EyeOff, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { m } from '#/paraglide/messages';

export function PosPinDisplay({ pin }: { pin: string | null }) {
	const [visible, setVisible] = useState(false);
	const [copied, setCopied] = useState(false);

	const copy = async () => {
		if (!pin) return;
		try {
			await navigator.clipboard.writeText(pin);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	};

	return (
		<div className="flex min-w-48 items-center gap-2 rounded-ui border border-ui-border bg-surface-muted p-2">
			<span className="grid size-9 shrink-0 place-items-center rounded-ui bg-surface text-brand shadow-sm">
				<KeyRound size={17} />
			</span>
			<code className="min-w-0 flex-1 text-center text-lg font-bold tracking-widest text-foreground">
				{pin ? (visible ? pin : '••••') : '----'}
			</code>
			<button
				type="button"
				onClick={() => setVisible((current) => !current)}
				disabled={!pin}
				className="ui-icon-button size-9 shrink-0 border-0"
				aria-label={visible ? m.hide_pin() : m.show_pin()}
			>
				{visible ? <EyeOff size={17} /> : <Eye size={17} />}
			</button>
			<button
				type="button"
				onClick={() => void copy()}
				disabled={!pin}
				className="ui-icon-button size-9 shrink-0 border-0"
				aria-label={m.copy_pin()}
			>
				{copied ? <Check size={17} /> : <Copy size={17} />}
			</button>
		</div>
	);
}
