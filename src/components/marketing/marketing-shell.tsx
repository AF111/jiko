import { Link } from '@tanstack/react-router';
import { ArrowUpRight, UtensilsCrossed } from 'lucide-react';
import ParaglideLocaleSwitcher from '#/components/locale-switcher';
import { m } from '#/paraglide/messages';
import { ThemeSwitcher } from '../theme-switcher';
import { RenderOnEnv } from '../conditions';

export function MarketingHeader() {
	return (
		<header className="relative z-30 mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
			<Link to="/" className="flex items-center gap-2.5 text-xl font-black">
				<span className="grid size-10 place-items-center rounded-ui bg-secondary text-white shadow-lg shadow-secondary/20">
					<UtensilsCrossed size={19} />
				</span>
				Jiko
			</Link>
			<div className="flex items-center gap-2">
				<ThemeSwitcher />
				<ParaglideLocaleSwitcher />
				<RenderOnEnv env={['development', 'staging']}>
					<Link
						to="/login"
						aria-label={m.team_login()}
						className="inline-flex items-center gap-1.5 rounded-ui border border-ui-border bg-surface/80 px-3 py-[5px] text-sm font-bold text-foreground backdrop-blur transition hover:border-secondary sm:px-4"
					>
						<span className="hidden sm:inline">{m.team_login()}</span>
						<ArrowUpRight size={14} />
					</Link>
				</RenderOnEnv>
			</div>
		</header>
	);
}

export function MarketingFooter() {
	return (
		<footer className="border-t border-ui-border bg-surface-muted">
			<div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
				<div>
					<p className="font-black text-foreground">Jiko</p>
					<p className="mt-1">{m.footer_mission()}</p>
				</div>
				<div className="flex flex-wrap items-center gap-x-5 gap-y-2">
					<Link to="/contact" className="font-semibold hover:text-foreground">
						{m.contact()}
					</Link>
					<Link to="/privacy" className="font-semibold hover:text-foreground">
						{m.privacy()}
					</Link>
					<Link to="/terms" className="font-semibold hover:text-foreground">
						{m.terms()}
					</Link>
					<RenderOnEnv env={['development', 'staging']}>
						<Link to="/login" className="font-semibold hover:text-foreground">
							{m.team_login()}
						</Link>
					</RenderOnEnv>
				</div>
			</div>
		</footer>
	);
}

export function LegalPage({
	eyebrow,
	title,
	intro,
	children,
}: {
	eyebrow: string;
	title: string;
	intro: string;
	children: React.ReactNode;
}) {
	return (
		<div className="min-h-screen bg-canvas text-foreground">
			<MarketingHeader />
			<main className="mx-auto max-w-4xl px-5 pb-24 pt-12 sm:px-8 sm:pt-20">
				<p className="text-sm font-black uppercase tracking-[0.2em] text-primary">
					{eyebrow}
				</p>
				<h1 className="mt-4 font-display text-5xl font-bold tracking-tight sm:text-6xl">
					{title}
				</h1>
				<p className="mt-5 max-w-2xl text-lg leading-8 text-muted">{intro}</p>
				<div className="mt-12 space-y-10 rounded-ui border border-ui-border bg-surface p-6 shadow-sm sm:p-10">
					{children}
				</div>
			</main>
			<MarketingFooter />
		</div>
	);
}

export function LegalSection({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<section>
			<h2 className="text-xl font-black">{title}</h2>
			<div className="mt-3 space-y-3 text-sm leading-7 text-muted">
				{children}
			</div>
		</section>
	);
}
