import { createFileRoute, Link } from '@tanstack/react-router';
import {
	ArrowRight,
	BadgeDollarSign,
	ChefHat,
	CreditCard,
	Gift,
	Laptop,
	LayoutGrid,
	MonitorPlay,
	Receipt,
	ShieldCheck,
	Sparkles,
	Store,
	TrendingUp,
	Users,
	UtensilsCrossed,
	Zap,
} from 'lucide-react';
import { useState, type ComponentType } from 'react';
import {
	MarketingFooter,
	MarketingHeader,
} from '#/components/marketing/marketing-shell';

export const Route = createFileRoute('/old/new')({
	head: () => ({
		meta: [
			{ title: 'What\'s New — Jiko' },
			{
				name: 'description',
				content:
					'Discover Jiko\'s full restaurant operating system: POS terminal, kitchen display, expense tracking, loyalty programs, and multi-branch management — built Somali-first.',
			},
			{
				name: 'keywords',
				content:
					'Jiko POS, restaurant point of sale, kitchen display system, restaurant loyalty, multi-branch restaurant management, Somali restaurant software',
			},
			{ name: 'robots', content: 'index, follow' },
			{ property: 'og:type', content: 'website' },
			{ property: 'og:site_name', content: 'Jiko' },
			{ property: 'og:title', content: 'What\'s New — Jiko' },
			{
				property: 'og:description',
				content:
					'The complete restaurant operating system: POS, kitchen display, financials, loyalty, and multi-branch — all in one platform.',
			},
		],
	}),
	component: WhatsNewPage,
});

/* ─── Feature data ─────────────────────────────────────────────── */

interface Feature {
	icon: ComponentType<{ size?: number; className?: string }>;
	title: string;
	description: string;
	color: string;
	tintClass: string;
}

const features: Feature[] = [
	{
		icon: Laptop,
		title: 'Full POS Terminal',
		description:
			'Fast order entry, cash drawer sessions, mid-shift drops, and end-of-day reconciliation — all from the browser.',
		color: 'text-primary',
		tintClass: 'bg-danger-tint',
	},
	{
		icon: ChefHat,
		title: 'Kitchen Display System',
		description:
			'Real-time ticket routing for kitchen staff. Track pending, preparing, and fulfilled items on any screen.',
		color: 'text-[#e07c38]',
		tintClass: 'bg-[color-mix(in_srgb,#e07c38_12%,var(--ui-surface))]',
	},
	{
		icon: MonitorPlay,
		title: 'Customer Display Screens',
		description:
			'Token-secured order callout boards for TVs in the waiting area. Customers see when their order is ready.',
		color: 'text-secondary',
		tintClass: 'bg-[color-mix(in_srgb,var(--secondary)_12%,var(--ui-surface))]',
	},
	{
		icon: BadgeDollarSign,
		title: 'Expense & Ledger Tracking',
		description:
			'Double-entry bookkeeping ledger, expense logging by category, and payment method breakdowns.',
		color: 'text-success',
		tintClass: 'bg-success-tint',
	},
	{
		icon: Gift,
		title: 'Loyalty & Customer Accounts',
		description:
			'Points per order, reward thresholds, account balances, and OTP-verified customer profiles.',
		color: 'text-info',
		tintClass: 'bg-info-tint',
	},
	{
		icon: Store,
		title: 'Multi-Branch Operations',
		description:
			'Assign items, staff, discounts, and payment methods independently across all your locations.',
		color: 'text-secondary',
		tintClass: 'bg-[color-mix(in_srgb,var(--secondary)_10%,var(--ui-surface))]',
	},
];

/* ─── Capability timeline items ───────────────────────────────── */

const capabilities = [
	{
		icon: CreditCard,
		label: 'Mobile & Cash Payments',
		detail: 'Accept local mobile money, card, and cash — with custom payment instructions.',
	},
	{
		icon: Receipt,
		label: 'Custom Receipts',
		detail: 'Branded headers, footers, modifier lines, and reprint support.',
	},
	{
		icon: LayoutGrid,
		label: 'Floor Plan & Table Maps',
		detail: 'Interactive dining room layouts with live table status tracking.',
	},
	{
		icon: TrendingUp,
		label: 'Reports & Analytics',
		detail: 'Sales, tax, payment method, and register reports — exportable and date-ranged.',
	},
	{
		icon: Users,
		label: 'Staff Roles & Audit Trail',
		detail: 'Granular permissions per branch, with immutable activity logging.',
	},
	{
		icon: ShieldCheck,
		label: 'Passwordless Login',
		detail: 'One-time email codes for staff. No shared passwords, no friction.',
	},
];

/* ─── Components ───────────────────────────────────────────────── */

function FeatureCard({ feature, index }: { feature: Feature; index: number }) {
	const Icon = feature.icon;
	return (
		<div
			className="group relative rounded-ui border border-ui-border bg-surface p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-ui-border-strong hover:shadow-xl hover:shadow-secondary/8"
			style={{ animationDelay: `${index * 80}ms` }}
		>
			<div
				className={`inline-flex size-11 items-center justify-center rounded-ui ${feature.tintClass}`}
			>
				<Icon size={21} className={feature.color} />
			</div>
			<h3 className="mt-4 text-lg font-black tracking-tight">{feature.title}</h3>
			<p className="mt-2 text-sm leading-6 text-muted">{feature.description}</p>
			<div className="mt-4 h-0.5 w-8 rounded-full bg-ui-border transition-all duration-300 group-hover:w-12 group-hover:bg-secondary" />
		</div>
	);
}

function CapabilityRow({
	item,
	isActive,
	onClick,
}: {
	item: (typeof capabilities)[number];
	isActive: boolean;
	onClick: () => void;
}) {
	const Icon = item.icon;
	return (
		<button
			type="button"
			onClick={onClick}
			className={`flex w-full items-start gap-4 rounded-ui border p-4 text-left transition-all duration-200 ${
				isActive
					? 'border-secondary/40 bg-[color-mix(in_srgb,var(--secondary)_6%,var(--ui-surface))] shadow-md shadow-secondary/8'
					: 'border-ui-border bg-surface hover:border-ui-border-strong'
			}`}
		>
			<span
				className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-ui transition-colors duration-200 ${
					isActive
						? 'bg-secondary text-white'
						: 'bg-surface-muted text-muted'
				}`}
			>
				<Icon size={17} />
			</span>
			<div className="min-w-0 flex-1">
				<p className="text-sm font-black">{item.label}</p>
				<p
					className={`overflow-hidden text-sm leading-6 text-muted transition-all duration-300 ${
						isActive ? 'mt-1 max-h-24 opacity-100' : 'max-h-0 opacity-0'
					}`}
				>
					{item.detail}
				</p>
			</div>
		</button>
	);
}

function DashboardPreview() {
	const stats = [
		{ label: 'Orders Today', value: '127', change: '+18%' },
		{ label: 'Revenue', value: '$4,280', change: '+12%' },
		{ label: 'Active Tables', value: '8/14', change: '' },
		{ label: 'Avg. Ticket', value: '$33.70', change: '+5%' },
	];
	return (
		<div className="relative">
			<div className="absolute -inset-6 rounded-[2rem] bg-secondary/8 blur-3xl" />
			<div className="relative overflow-hidden rounded-ui border border-ui-border bg-surface shadow-2xl shadow-secondary/10">
				{/* Title bar */}
				<div className="flex items-center justify-between border-b border-ui-border bg-surface-muted px-5 py-3.5">
					<div className="flex items-center gap-3">
						<span className="grid size-8 place-items-center rounded-ui bg-secondary text-white shadow shadow-secondary/20">
							<UtensilsCrossed size={15} />
						</span>
						<div>
							<p className="text-xs font-black">Jiko Dashboard</p>
							<p className="text-[10px] font-bold uppercase tracking-wider text-muted">
								Live Overview
							</p>
						</div>
					</div>
					<span className="flex items-center gap-1.5 rounded-full border border-success/30 bg-success-tint px-2.5 py-1 text-[10px] font-black text-success">
						<span className="relative flex size-1.5">
							<span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-40" />
							<span className="relative inline-flex size-1.5 rounded-full bg-success" />
						</span>
						Online
					</span>
				</div>
				{/* Stats grid */}
				<div className="grid grid-cols-2 gap-3 p-4">
					{stats.map((stat) => (
						<div
							key={stat.label}
							className="rounded-ui border border-ui-border bg-surface-muted p-4"
						>
							<p className="text-[11px] font-bold text-muted">{stat.label}</p>
							<div className="mt-2 flex items-end justify-between gap-2">
								<p className="text-xl font-black tracking-tight">
									{stat.value}
								</p>
								{stat.change && (
									<p className="text-[10px] font-bold text-success">
										{stat.change}
									</p>
								)}
							</div>
						</div>
					))}
				</div>
				{/* Activity bar */}
				<div className="mx-4 mb-4 rounded-ui bg-danger-tint p-4">
					<div className="flex items-center justify-between">
						<p className="text-xs font-black">Recent Activity</p>
						<Zap size={14} className="text-primary" />
					</div>
					<div className="mt-3 space-y-2">
						{[
							'Order #047 completed — Table 3',
							'New customer registered via QR',
							'Cash register session opened — Branch 2',
						].map((item) => (
							<div
								key={item}
								className="flex items-center gap-2 text-[11px] text-muted"
							>
								<Sparkles
									size={11}
									className="shrink-0 text-primary"
								/>
								{item}
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

/* ─── Page ─────────────────────────────────────────────────────── */

function WhatsNewPage() {
	const [activeCapability, setActiveCapability] = useState(0);

	return (
		<div className="flex min-h-screen flex-col overflow-hidden bg-canvas text-foreground">
			{/* Aurora BG + Header */}
			<div className="relative">
				<div className="marketing-aurora pointer-events-none absolute inset-0" />
				<MarketingHeader />

				{/* ── Hero ────────────────────────────────────── */}
				<section className="relative mx-auto max-w-5xl px-5 pb-20 pt-14 text-center sm:px-8 sm:pb-28 sm:pt-24">
					<div className="inline-flex items-center gap-2 rounded-ui border border-primary/30 bg-danger-tint px-3 py-1.5 text-xs font-black uppercase tracking-[0.12em] text-primary">
						<Sparkles size={13} />
						What's New
					</div>
					<h1 className="mx-auto mt-7 max-w-4xl font-display text-5xl font-bold leading-[0.98] tracking-[-0.04em] sm:text-7xl lg:text-[5.2rem]">
						More than menus.{' '}
						<span className="bg-gradient-to-r from-secondary to-primary bg-clip-text text-transparent">
							A complete restaurant OS.
						</span>
					</h1>
					<p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-muted sm:text-xl">
						POS terminals, kitchen displays, expense ledgers, loyalty
						programs, and multi-branch control — everything your restaurant
						needs to operate, in one platform built for East Africa.
					</p>
					<div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
						<Link
							to="/"
							className="inline-flex h-12 items-center gap-2 rounded-ui bg-secondary px-6 text-sm font-black text-white shadow-lg shadow-secondary/20 transition hover:-translate-y-0.5 hover:bg-brand-dark"
						>
							Join the Waitlist
							<ArrowRight size={16} />
						</Link>
						<a
							href="#features"
							className="inline-flex h-12 items-center gap-2 rounded-ui border border-ui-border bg-surface/80 px-6 text-sm font-bold text-foreground backdrop-blur transition hover:border-secondary"
						>
							Explore Features
						</a>
					</div>
				</section>
			</div>

			{/* ── Feature Grid ─────────────────────────────── */}
			<section
				id="features"
				className="border-t border-ui-border bg-surface-muted"
			>
				<div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
					<div className="text-center">
						<p className="text-sm font-black uppercase tracking-[0.2em] text-primary">
							Core Capabilities
						</p>
						<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">
							Everything under one roof
						</h2>
						<p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted">
							From front-of-house to back-office, Jiko handles every part of
							your operation so you can focus on the food.
						</p>
					</div>
					<div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
						{features.map((feature, i) => (
							<FeatureCard key={feature.title} feature={feature} index={i} />
						))}
					</div>
				</div>
			</section>

			{/* ── Dashboard Preview + Capabilities ─────────── */}
			<section className="border-t border-ui-border">
				<div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-2 lg:items-center">
					<div>
						<p className="text-sm font-black uppercase tracking-[0.2em] text-primary">
							Built for the way you work
						</p>
						<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">
							See it in action
						</h2>
						<p className="mt-4 max-w-lg text-base leading-7 text-muted">
							A real-time dashboard that keeps you connected to every branch,
							every register, and every order — no matter where you are.
						</p>
						<div className="mt-8 space-y-2.5">
							{capabilities.map((item, i) => (
								<CapabilityRow
									key={item.label}
									item={item}
									isActive={activeCapability === i}
									onClick={() => setActiveCapability(i)}
								/>
							))}
						</div>
					</div>
					<div className="mx-auto w-full max-w-md lg:mx-0 lg:max-w-none">
						<DashboardPreview />
					</div>
				</div>
			</section>

			{/* ── CTA Banner ───────────────────────────────── */}
			<section className="border-t border-ui-border bg-surface-muted">
				<div className="mx-auto max-w-4xl px-5 py-20 text-center sm:px-8 sm:py-28">
					<div className="inline-flex size-14 items-center justify-center rounded-ui bg-secondary text-white shadow-lg shadow-secondary/20">
						<UtensilsCrossed size={24} />
					</div>
					<h2 className="mt-6 font-display text-4xl font-bold tracking-tight sm:text-5xl">
						Ready to modernize your restaurant?
					</h2>
					<p className="mx-auto mt-4 max-w-xl text-base leading-7 text-muted">
						Join the waitlist today and be among the first to experience the
						complete Jiko platform — built Somali-first, for restaurants
						everywhere.
					</p>
					<Link
						to="/"
						className="mt-8 inline-flex h-12 items-center gap-2 rounded-ui bg-secondary px-7 text-sm font-black text-white shadow-lg shadow-secondary/20 transition hover:-translate-y-0.5 hover:bg-brand-dark"
					>
						<Sparkles size={15} />
						Get Early Access
					</Link>
				</div>
			</section>

			<MarketingFooter />
		</div>
	);
}
