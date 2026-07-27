import { countryFlagEmoji, normalizeCountryCode } from '#/lib/country';
import { releaseLabel } from '#/lib/release';
import { m } from '#/paraglide/messages';

export function GlobalReleaseFooter({ countryCode }: { countryCode: string }) {
	const normalizedCountry = normalizeCountryCode(countryCode);

	return (
		<footer className="border-t border-slate-200 dark:border-white/10 px-4 py-3 text-center text-xs dark:text-white/70">
			<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-3 gap-y-1">
				<span className="font-mono">Jiko {releaseLabel()}</span>
				<span aria-hidden="true" className="text-white/30">
					•
				</span>
				<span>
					{m.served_from_country({
						flag: countryFlagEmoji(normalizedCountry),
						countryCode: normalizedCountry,
					})}
				</span>
			</div>
		</footer>
	);
}
