import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type ChoiceMenuOption<T extends string> = {
	value: T;
	label: string;
	shortLabel?: string;
	icon?: React.ReactNode;
};

export function ChoiceMenu<T extends string>({
	label,
	value,
	options,
	onChange,
	icon,
	align = 'right',
	fullWidth = false,
	compact = false,
	id,
	describedBy,
	invalid = false,
	disabled = false,
}: {
	label: string;
	value: T;
	options: Array<ChoiceMenuOption<T>>;
	onChange: (value: T) => void;
	icon?: React.ReactNode;
	align?: 'left' | 'right';
	fullWidth?: boolean;
	compact?: boolean;
	id?: string;
	describedBy?: string;
	invalid?: boolean;
	disabled?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const selected = options.find((option) => option.value === value);

	useEffect(() => {
		if (!open) return;

		const closeOnOutsideClick = (event: PointerEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		};
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};

		document.addEventListener('pointerdown', closeOnOutsideClick);
		document.addEventListener('keydown', closeOnEscape);
		return () => {
			document.removeEventListener('pointerdown', closeOnOutsideClick);
			document.removeEventListener('keydown', closeOnEscape);
		};
	}, [open]);

	return (
		<div ref={rootRef} className={`relative ${fullWidth ? 'w-full' : ''}`}>
			<button
				id={id}
				type="button"
				aria-label={label}
				aria-haspopup="menu"
				aria-expanded={open}
				aria-describedby={describedBy}
				aria-invalid={invalid}
				disabled={disabled}
				onClick={() => setOpen((current) => !current)}
				className={`ui-button ui-button--secondary disabled:cursor-wait disabled:opacity-60 ${
					compact ? 'ui-button--small' : ''
				} ${fullWidth ? 'w-full justify-between' : ''}`}
			>
				{icon}
				<span className="truncate">{selected?.label ?? label}</span>
				<ChevronDown
					aria-hidden="true"
					size={14}
					className={`shrink-0 text-muted transition-transform ${
						open ? 'rotate-180' : ''
					}`}
				/>
			</button>

			{open && (
				<div
					role="menu"
					aria-label={label}
					className={`ui-menu absolute top-full z-50 mt-2 min-w-44 p-1 ${
						fullWidth ? 'w-full' : ''
					} ${align === 'right' ? 'right-0' : 'left-0'}`}
				>
					{options.map((option) => {
						const isSelected = option.value === value;
						return (
							<button
								key={option.value}
								type="button"
								role="menuitemradio"
								aria-checked={isSelected}
								onClick={() => {
									setOpen(false);
									if (!isSelected) onChange(option.value);
								}}
								className={`flex min-h-10 w-full items-center gap-2 rounded-ui px-2 text-left text-sm transition ${
									isSelected
										? 'bg-info-tint font-semibold text-foreground'
										: 'text-muted hover:bg-surface-muted hover:text-foreground'
								}`}
							>
								{option.icon ??
									(option.shortLabel ? (
										<span className="grid size-7 shrink-0 place-items-center rounded-ui border border-ui-border bg-surface text-xs font-bold uppercase text-muted">
											{option.shortLabel}
										</span>
									) : null)}
								<span className="min-w-0 flex-1 truncate">{option.label}</span>
								{isSelected && (
									<Check
										aria-hidden="true"
										size={16}
										className="shrink-0 text-brand"
									/>
								)}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}
