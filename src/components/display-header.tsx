import { Clock3 } from 'lucide-react';
import type { ReactNode } from 'react';
import { getLocale } from '#/paraglide/runtime';
import { NetworkStatus } from './network-status';
import { ResponsiveImage } from './responsive-image';

export function DisplayHeader({
	logoUrl,
	fallbackIcon,
	title,
	subtitle,
	now,
	timeZone,
	timeFormat,
	hasConnectionError,
	controls,
}: {
	logoUrl?: string | null;
	fallbackIcon: ReactNode;
	title: string;
	subtitle: string;
	now: Date;
	timeZone?: string;
	timeFormat?: string;
	hasConnectionError: boolean;
	controls?: ReactNode;
}) {
	return (
		<header className="sticky top-0 z-30 border-b border-white/10 bg-[var(--bg-dark)]/95 px-4 py-3 text-white backdrop-blur-xl sm:px-6">
			<div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-3">
				<div className="flex min-w-0 flex-1 items-center gap-3">
					{logoUrl ? (
						<span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white p-1">
							<ResponsiveImage
								src={logoUrl}
								imageSlot="logo-small"
								alt=""
								className="size-full object-contain"
							/>
						</span>
					) : (
						<span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-white shadow-lg shadow-secondary/20">
							{fallbackIcon}
						</span>
					)}
					<div className="min-w-0">
						<h1 className="truncate text-base font-black sm:text-lg">
							{title}
						</h1>
						<p className="truncate text-xs text-white/50">{subtitle}</p>
					</div>
				</div>
				<div className="flex flex-wrap items-center justify-end gap-2">
					{controls}
					<NetworkStatus hasConnectionError={hasConnectionError} />
					<div className="flex items-center gap-2 font-mono text-lg font-black sm:text-2xl">
						<Clock3 className="hidden text-brand sm:block" size={20} />
						{now.toLocaleTimeString(getLocale(), {
							timeZone,
							hour: '2-digit',
							minute: '2-digit',
							second: '2-digit',
							hour12: timeFormat ? timeFormat === '12h' : undefined,
						})}
					</div>
				</div>
			</div>
		</header>
	);
}
