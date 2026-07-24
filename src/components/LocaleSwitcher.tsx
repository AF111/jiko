import { Check, ChevronDown, Languages } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { m } from "#/paraglide/messages";
import { getLocale, locales, setLocale } from "#/paraglide/runtime";

export default function ParaglideLocaleSwitcher() {
	const currentLocale = getLocale();
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;

		function closeOnOutsideClick(event: PointerEvent) {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		}

		function closeOnEscape(event: KeyboardEvent) {
			if (event.key === "Escape") setOpen(false);
		}

		document.addEventListener("pointerdown", closeOnOutsideClick);
		document.addEventListener("keydown", closeOnEscape);
		return () => {
			document.removeEventListener("pointerdown", closeOnOutsideClick);
			document.removeEventListener("keydown", closeOnEscape);
		};
	}, [open]);

	return (
		<div ref={rootRef} className="relative">
			<button
				type="button"
				aria-label={m.language_label()}
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-600 shadow-sm transition hover:border-neutral-300 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/15"
			>
				<Languages aria-hidden="true" className="text-brand" size={15} />
				<span>{currentLocale === "en" ? m.english() : m.somali()}</span>
				<ChevronDown
					aria-hidden="true"
					className={`text-neutral-400 transition-transform ${open ? "rotate-180" : ""}`}
					size={13}
				/>
			</button>

			{open && (
				<div
					role="menu"
					aria-label={m.language_label()}
					className="absolute right-0 top-full z-50 mt-2 w-44 overflow-hidden rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl shadow-black/10"
				>
					{locales.map((locale) => {
						const selected = locale === currentLocale;
						return (
							<button
								key={locale}
								type="button"
								role="menuitemradio"
								aria-checked={selected}
								onClick={() => {
									setOpen(false);
									if (!selected) setLocale(locale);
								}}
								className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition ${
									selected
										? "bg-brand/10 font-semibold text-brand-dark"
										: "text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
								}`}
							>
								<span className="grid size-7 place-items-center rounded-md border border-neutral-200 bg-white text-[10px] font-bold uppercase text-neutral-500">
									{locale}
								</span>
								<span className="flex-1">
									{locale === "en" ? m.english() : m.somali()}
								</span>
								{selected && <Check aria-hidden="true" size={15} />}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}
