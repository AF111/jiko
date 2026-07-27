import { Check, LayoutGrid, PanelLeft } from 'lucide-react';
import type { StorefrontStyle } from '#/lib/storefront-style';
import { m } from '#/paraglide/messages';

const styles: Array<{
	value: StorefrontStyle;
	name: () => string;
	description: () => string;
	icon: typeof LayoutGrid;
}> = [
	{
		value: 'showcase',
		name: m.storefront_showcase,
		description: m.storefront_showcase_description,
		icon: LayoutGrid,
	},
	{
		value: 'market',
		name: m.storefront_market,
		description: m.storefront_market_description,
		icon: PanelLeft,
	},
];

export function StorefrontStylePicker({
	value,
	onChange,
}: {
	value: StorefrontStyle;
	onChange: (value: StorefrontStyle) => void;
}) {
	return (
		<fieldset className="md:col-span-2">
			<legend className="text-sm font-semibold text-foreground">
				{m.storefront_style()}
			</legend>
			<p className="mt-1 text-xs leading-5 text-muted">
				{m.storefront_style_description()}
			</p>
			<div className="mt-3 grid gap-3 sm:grid-cols-2">
				{styles.map((option) => {
					const selected = value === option.value;
					const Icon = option.icon;
					return (
						<label
							key={option.value}
							className={`relative cursor-pointer rounded-ui border p-4 transition ${
								selected
									? 'border-brand bg-info-tint'
									: 'border-ui-border bg-surface hover:border-ui-border-strong'
							}`}
						>
							<input
								type="radio"
								name="storefrontStyle"
								value={option.value}
								checked={selected}
								onChange={() => onChange(option.value)}
								className="sr-only"
							/>
							<div className="mb-4 grid h-24 grid-cols-[2.5rem_1fr] gap-2 overflow-hidden rounded-ui border border-ui-border bg-canvas p-2">
								<div
									className={
										option.value === 'market'
											? 'rounded-ui bg-brand'
											: 'col-span-2 h-8 rounded-ui bg-gradient-to-r from-brand to-accent'
									}
								/>
								<div
									className={`space-y-2 ${
										option.value === 'showcase' ? 'col-span-2' : ''
									}`}
								>
									<div className="h-3 w-2/3 rounded-ui bg-ui-border-strong" />
									<div className="grid grid-cols-2 gap-2">
										<div className="h-8 rounded-ui bg-surface" />
										<div className="h-8 rounded-ui bg-surface" />
									</div>
								</div>
							</div>
							<div className="flex items-start gap-3">
								<span className="grid size-9 shrink-0 place-items-center rounded-ui bg-surface text-brand">
									<Icon size={17} />
								</span>
								<span className="min-w-0 flex-1">
									<span className="flex items-center gap-2 text-sm font-bold text-foreground">
										{option.name()}
										{option.value === 'showcase' && (
											<span className="ui-badge bg-surface-muted text-muted">
												{m.default_style()}
											</span>
										)}
									</span>
									<span className="mt-1 block text-xs leading-5 text-muted">
										{option.description()}
									</span>
								</span>
								<span
									className={`grid size-5 shrink-0 place-items-center rounded-full border ${
										selected
											? 'border-brand bg-brand text-white'
											: 'border-ui-border'
									}`}
								>
									{selected && <Check size={12} strokeWidth={3} />}
								</span>
							</div>
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}
