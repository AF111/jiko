import { useForm } from '@tanstack/react-form';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import {
	BadgeCheck,
	BarChart3,
	CheckCircle2,
	ChefHat,
	CloudOff,
	CreditCard,
	Gift,
	Laptop,
	LayoutGrid,
	Loader2,
	Mail,
	Minus,
	Receipt,
	ShieldCheck,
	Smartphone,
	Sparkles,
	Store,
	UtensilsCrossed,
	WifiOff,
	Zap,
} from 'lucide-react';
import { useId, useState } from 'react';
import { submitFormAndFocusFirstError } from '#/components/admin/app-form';
import {
	MarketingFooter,
	MarketingHeader,
} from '#/components/marketing/marketing-shell';
import { joinWaitlist } from '#/data/waitlist.functions';

const description =
	'Jiko is the complete Somali-first restaurant operating system. Advanced POS, offline-first cloud, EVC Plus integration, multi-branch control, and smart kitchen displays designed for Mogadishu and East Africa.';

export const Route = createFileRoute('/new')({
	head: () => ({
		meta: [
			{ title: "What's New — Jiko Restaurant OS" },
			{ name: 'description', content: description },
			{
				name: 'keywords',
				content:
					'Jiko POS, restaurant point of sale Somalia, kitchen display system Mogadishu, restaurant loyalty, multi-branch restaurant management, offline POS, EVC Plus POS, eDahab integration, Somali restaurant software',
			},
			{ name: 'robots', content: 'index, follow' },
			{ property: 'og:type', content: 'website' },
			{ property: 'og:site_name', content: 'Jiko' },
			{ property: 'og:title', content: "What's New — Jiko Restaurant OS" },
			{ property: 'og:description', content: description },
		],
		scripts: [
			{
				type: 'application/ld+json',
				children: JSON.stringify({
					'@context': 'https://schema.org',
					'@type': 'SoftwareApplication',
					name: 'Jiko',
					applicationCategory: 'BusinessApplication',
					operatingSystem: 'Web',
					description,
					audience: {
						'@type': 'Audience',
						audienceType: 'Restaurants, cafés and food businesses in Somalia',
					},
					offers: {
						'@type': 'Offer',
						price: '0',
						priceCurrency: 'USD',
					},
				}),
			},
		],
	}),
	component: WhatsNewPage,
});

/* ─── Helpers ──────────────────────────────────────────────────── */

function diceBearAvatar(seed: string) {
	const query = new URLSearchParams({
		seed,
		backgroundType: 'gradientLinear',
		backgroundColor: 'ff6e61,6b5b95,87af4b,93a9d2',
		fontFamily: 'Arial',
		fontSize: '38',
		fontWeight: '700',
	});
	return `https://api.dicebear.com/9.x/initials/svg?${query.toString()}`;
}

/* ─── Data ─────────────────────────────────────────────────────── */

const features = [
	{
		icon: Laptop,
		title: 'Full POS Terminal',
		description:
			'Lightning-fast order entry built for high volume. Manage cash drawer sessions, split bills, and handle end-of-day reconciliation seamlessly from any browser.',
		color: 'text-primary',
		tintClass: 'bg-danger-tint',
	},
	{
		icon: CloudOff,
		title: 'Offline-First Reliability',
		description:
			'Power outages or internet drops? No problem. Keep taking orders and payments offline; Jiko syncs automatically when the connection returns.',
		color: 'text-secondary',
		tintClass: 'bg-[color-mix(in_srgb,var(--secondary)_12%,var(--ui-surface))]',
	},
	{
		icon: Store,
		title: 'Multi-Branch Operations',
		description:
			'Manage 1 or 100 locations from one dashboard. Set branch-specific pricing, menus, staff permissions, and track stock across all your sites.',
		color: 'text-success',
		tintClass: 'bg-success-tint',
	},
	{
		icon: Smartphone,
		title: 'Mobile Money Ready',
		description:
			'Deep integration for the local economy. Seamlessly process EVC Plus, eDahab, and ZAAD payments right at the POS without manual verification.',
		color: 'text-info',
		tintClass: 'bg-info-tint',
	},
	{
		icon: Gift,
		title: 'Smart Loyalty & Discounts',
		description:
			'Keep customers coming back with OTP-verified accounts, points-per-order, reward thresholds, and powerful branch-specific discount codes.',
		color: 'text-[#e07c38]',
		tintClass: 'bg-[color-mix(in_srgb,#e07c38_12%,var(--ui-surface))]',
	},
	{
		icon: ChefHat,
		title: 'Advanced Kitchen Display',
		description:
			'Ditch paper tickets. Real-time KOT routing for kitchen staff. Track pending, preparing, and fulfilled items on dedicated kitchen screens.',
		color: 'text-primary',
		tintClass: 'bg-danger-tint',
	},
];

const capabilities = [
	{
		icon: CreditCard,
		label: 'Native Mobile Money',
		detail:
			'Accept EVC Plus and eDahab instantly. No more checking SMS messages on a separate phone to verify payments.',
	},
	{
		icon: Receipt,
		label: 'Custom Printed Receipts',
		detail:
			'Branded headers, footers, Somali/English translation lines, and automatic reprint support for the kitchen.',
	},
	{
		icon: LayoutGrid,
		label: 'Floor Plan & Table Maps',
		detail:
			'Interactive dining room layouts with live table status tracking and multi-table order merging.',
	},
	{
		icon: BarChart3,
		label: 'Real-Time Analytics',
		detail:
			'Detailed sales, tax, payment method, and register reports — exportable and date-ranged across branches.',
	},
];

const competitors = [
	{
		name: 'Jiko',
		offline: true,
		kds: true,
		loyalty: true,
		multi: true,
		lingual: true,
		ledger: true,
	},
	{
		name: 'Odoo',
		offline: true,
		kds: true,
		loyalty: true,
		multi: true,
		lingual: false,
		ledger: true,
	},
	{
		name: 'Loyverse',
		offline: true,
		kds: true,
		loyalty: true,
		multi: true,
		lingual: false,
		ledger: false,
	},
	{
		name: 'eDurdur',
		offline: false,
		kds: false,
		loyalty: false,
		multi: true,
		lingual: true,
		ledger: true,
	},
	{
		name: 'SameSoftware',
		offline: false,
		kds: false,
		loyalty: false,
		multi: true,
		lingual: true,
		ledger: false,
	},
	{
		name: 'SuperPOS',
		offline: true,
		kds: false,
		loyalty: false,
		multi: true,
		lingual: true,
		ledger: false,
	},
];

const testimonials = [
	{
		id: '1',
		quote:
			"The offline support saved our operations during the last major internet outage. We didn't miss a single order while other cafes had to turn away customers.",
		author: 'Busy Cafe in Hodan',
		type: 'Coffee & Pastries',
		initials: 'H',
	},
	{
		id: '2',
		quote:
			'Managing our 3 branches used to take hours of manual syncing. Now we see everything in one real-time dashboard. The discount code system is brilliant.',
		author: 'Fast Food Chain',
		type: 'Multi-Location',
		initials: 'FF',
	},
	{
		id: '3',
		quote:
			'Direct EVC Plus integration at the POS makes our checkout 10x faster during the lunch rush. No more manual entry errors from cashiers.',
		author: 'Fine Dining Restaurant',
		type: 'Full Service',
		initials: 'FD',
	},
];

/* ─── Components ───────────────────────────────────────────────── */

function WaitlistForm({ compact = false }: { compact?: boolean }) {
	const submitWaitlist = useServerFn(joinWaitlist);
	const emailId = useId();
	const [result, setResult] = useState<'idle' | 'success' | 'error'>('idle');
	const form = useForm({
		defaultValues: { email: '' },
		onSubmit: async ({ value }) => {
			setResult('idle');
			try {
				await submitWaitlist({ data: { email: value.email } });
				setResult('success');
				form.reset();
			} catch {
				setResult('error');
			}
		},
	});

	if (result === 'success') {
		return (
			<output className="flex items-start gap-3 rounded-2xl border border-success/40 bg-success-tint p-4 text-left text-success">
				<BadgeCheck className="mt-0.5 shrink-0" size={20} />
				<div>
					<p className="font-black">You're on the list!</p>
					<p className="mt-0.5 text-sm">
						Thank you for joining. We'll be in touch soon with early access.
					</p>
				</div>
			</output>
		);
	}

	return (
		<div>
			<form
				onSubmit={(event) => {
					void submitFormAndFocusFirstError(event, form.handleSubmit);
				}}
				className={
					compact
						? 'flex flex-col gap-2 sm:flex-row'
						: 'relative rounded-ui border border-ui-border bg-surface p-2 text-left shadow-xl shadow-secondary/10 sm:flex'
				}
			>
				<form.Field
					name="email"
					validators={{
						onBlur: ({ value }) =>
							/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
								? undefined
								: 'Please enter a valid email address',
					}}
				>
					{(field) => (
						<div className="min-w-0 flex-1">
							<label className="sr-only" htmlFor={emailId}>
								Email Address
							</label>
							<div className="relative">
								<Mail
									size={17}
									className={`absolute left-4 top-1/2 -translate-y-1/2 ${compact ? 'text-muted' : 'text-muted'}`}
								/>
								<input
									id={emailId}
									name={field.name}
									type="email"
									required
									value={field.state.value}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
									placeholder="owner@restaurant.so"
									className={`h-12 w-full bg-surface pl-11 pr-4 text-sm font-medium outline-none placeholder:text-muted focus:ring-2 focus:ring-info/40 ${
										compact
											? 'rounded-xl border border-ui-border'
											: 'rounded-ui'
									} aria-invalid:ring-2 aria-invalid:ring-primary`}
								/>
							</div>
							{field.state.meta.errors[0] && (
								<p className="px-2 pt-1 text-xs font-semibold text-primary">
									{String(field.state.meta.errors[0])}
								</p>
							)}
						</div>
					)}
				</form.Field>
				<form.Subscribe
					selector={(state) => [state.canSubmit, state.isSubmitting]}
				>
					{([canSubmit, isSubmitting]) => (
						<button
							type="submit"
							disabled={!canSubmit || isSubmitting}
							className={`inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 bg-secondary px-5 text-sm font-black text-white shadow-lg shadow-secondary/20 transition hover:-translate-y-0.5 hover:bg-brand-dark disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto ${
								compact ? 'rounded-xl' : 'rounded-ui'
							}`}
						>
							{isSubmitting ? (
								<Loader2 size={16} className="animate-spin" />
							) : (
								<Sparkles size={16} />
							)}
							{isSubmitting ? 'Please wait...' : 'Get Early Access'}
						</button>
					)}
				</form.Subscribe>
			</form>
			{result === 'error' && (
				<p className="mt-2 text-sm font-semibold text-primary" role="alert">
					Unable to join waitlist. Please try again.
				</p>
			)}
		</div>
	);
}

function FeatureCard({
	feature,
	index,
}: {
	feature: (typeof features)[0];
	index: number;
}) {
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
			<h3 className="mt-4 text-lg font-black tracking-tight">
				{feature.title}
			</h3>
			<p className="mt-2 text-sm leading-6 text-muted">{feature.description}</p>
			<div className="mt-4 h-0.5 w-8 rounded-full bg-ui-border transition-all duration-300 group-hover:w-12 group-hover:bg-secondary" />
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
						The Future of Hospitality
					</div>
					<h1 className="mx-auto mt-7 max-w-4xl font-display text-5xl font-bold leading-[0.98] tracking-[-0.04em] sm:text-7xl lg:text-[5.2rem]">
						More than menus.{' '}
						<span className="bg-gradient-to-r from-secondary to-primary bg-clip-text text-transparent">
							A complete restaurant OS.
						</span>
					</h1>
					<p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-muted sm:text-xl">
						Offline-first POS, mobile money integration, multi-branch control,
						discounts, and smart kitchen displays — built specifically for
						Somalia and East Africa.
					</p>

					{/* Embedded Waitlist */}
					<div className="mx-auto mt-10 max-w-md">
						<WaitlistForm />
						<p className="mt-4 text-xs font-semibold text-muted">
							<ShieldCheck size={13} className="mr-1 inline" />
							We will only use your email to invite you to the private beta.
						</p>
					</div>
				</section>
			</div>

			{/* ── Feature Grid ─────────────────────────────── */}
			<section
				id="features"
				className="border-t border-ui-border bg-surface-muted relative"
			>
				{/* Abstract Vector Art Background */}
				<div className="absolute top-0 right-0 p-20 opacity-5 pointer-events-none">
					<UtensilsCrossed size={400} />
				</div>
				<div className="absolute bottom-0 left-0 p-20 opacity-5 pointer-events-none">
					<WifiOff size={400} />
				</div>

				<div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28 relative z-10">
					<div className="text-center">
						<p className="text-sm font-black uppercase tracking-[0.2em] text-primary">
							Core Capabilities
						</p>
						<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">
							Everything under one roof
						</h2>
						<p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted">
							From managing a single cafe to operating a multi-branch empire,
							Jiko handles every part of your operation so you can focus on the
							food.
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
							Fast, fluid, and focused
						</h2>
						<p className="mt-4 max-w-lg text-base leading-7 text-muted">
							A real-time dashboard that keeps you connected to every branch,
							every register, and every order — no matter where you are.
							Designed to be learned in minutes by cashiers and managers alike.
						</p>
						<div className="mt-8 space-y-2.5">
							{capabilities.map((item, i) => {
								const Icon = item.icon;
								const isActive = activeCapability === i;
								return (
									<button
										key={item.label}
										type="button"
										onClick={() => setActiveCapability(i)}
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
													isActive
														? 'mt-1 max-h-24 opacity-100'
														: 'max-h-0 opacity-0'
												}`}
											>
												{item.detail}
											</p>
										</div>
									</button>
								);
							})}
						</div>
					</div>

					<div className="relative mx-auto w-full max-w-md lg:mx-0 lg:max-w-none">
						<div className="absolute -inset-6 rounded-[2rem] bg-secondary/8 blur-3xl" />
						<div className="relative overflow-hidden rounded-ui border border-ui-border bg-surface shadow-2xl shadow-secondary/10">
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
							<div className="grid grid-cols-2 gap-3 p-4">
								{[
									{ label: 'Orders Today', value: '127', change: '+18%' },
									{ label: 'Revenue', value: '$4,280', change: '+12%' },
									{ label: 'Active Tables', value: '8/14', change: '' },
									{ label: 'Avg. Ticket', value: '$33.70', change: '+5%' },
								].map((stat) => (
									<div
										key={stat.label}
										className="rounded-ui border border-ui-border bg-surface-muted p-4"
									>
										<p className="text-[11px] font-bold text-muted">
											{stat.label}
										</p>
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
							<div className="mx-4 mb-4 rounded-ui bg-danger-tint p-4">
								<div className="flex items-center justify-between">
									<p className="text-xs font-black">Recent Activity</p>
									<Zap size={14} className="text-primary" />
								</div>
								<div className="mt-3 space-y-2">
									{[
										'Order #047 completed — Table 3',
										'EVC Plus payment received — $45.00',
										'Cash register session closed — Branch 2',
									].map((item) => (
										<div
											key={item}
											className="flex items-center gap-2 text-[11px] text-muted"
										>
											<Sparkles size={11} className="shrink-0 text-primary" />
											{item}
										</div>
									))}
								</div>
							</div>
						</div>
					</div>
				</div>
			</section>

			{/* ── Integrations Banner ────────────────────────── */}
			<section className="border-t border-ui-border bg-surface py-12 overflow-hidden">
				<div className="mx-auto max-w-6xl px-5 text-center">
					<p className="text-xs font-black uppercase tracking-[0.2em] text-muted mb-8">
						Coming Soon: Deep Delivery Integrations
					</p>
					<div className="flex flex-wrap items-center justify-center gap-12 sm:gap-20 opacity-60 grayscale hover:grayscale-0 transition-all duration-500">
						<div className="flex items-center gap-3 font-display font-black text-2xl tracking-tighter text-[#F2C94C]">
							<div className="size-8 rounded-full bg-[#F2C94C] flex items-center justify-center text-black">
								<span className="text-xl">R</span>
							</div>
							Rikaab
						</div>
						<div className="flex items-center gap-3 font-display font-black text-2xl tracking-tighter text-[#00A859]">
							<div className="size-8 rounded-full bg-[#00A859] flex items-center justify-center text-white">
								<span className="text-xl">G</span>
							</div>
							Geeye
						</div>
					</div>
				</div>
			</section>

			{/* ── Competitor Comparison ────────────────────── */}
			<section className="border-t border-ui-border bg-surface-muted">
				<div className="mx-auto max-w-5xl px-5 py-20 sm:px-8 sm:py-28">
					<div className="text-center">
						<p className="text-sm font-black uppercase tracking-[0.2em] text-primary">
							Why Jiko?
						</p>
						<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">
							Built differently for Mogadishu
						</h2>
						<p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted">
							See how Jiko outshines generic, legacy, and cloud-only POS systems
							currently used in the local market.
						</p>
					</div>

					<div className="mt-14 overflow-x-auto rounded-ui border border-ui-border bg-surface shadow-xl shadow-secondary/5">
						<table className="w-full text-left text-sm">
							<thead className="border-b border-ui-border bg-surface-muted text-xs uppercase tracking-wider text-muted">
								<tr>
									<th className="p-4 font-black">System</th>
									<th className="p-4 font-black">Offline Support</th>
									<th className="p-4 font-black">Smart KDS</th>
									<th className="p-4 font-black">Loyalty & Discounts</th>
									<th className="p-4 font-black">Multi-Branch</th>
									<th className="p-4 font-black">Somali-First UI</th>
									<th className="p-4 font-black">Double-Entry Ledger</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-ui-border">
								{competitors.map((comp) => (
									<tr
										key={comp.name}
										className={comp.name === 'Jiko' ? 'bg-danger-tint/30' : ''}
									>
										<td className="p-4 font-black">
											{comp.name}
											{comp.name === 'Jiko' && (
												<span className="ml-2 inline-flex items-center rounded-full bg-primary px-2 py-0.5 text-[10px] font-black text-white">
													Our Pick
												</span>
											)}
										</td>
										<td className="p-4">
											{comp.offline ? (
												<CheckCircle2 size={18} className="text-success" />
											) : (
												<Minus size={18} className="text-muted/50" />
											)}
										</td>
										<td className="p-4">
											{comp.kds ? (
												<CheckCircle2 size={18} className="text-success" />
											) : (
												<Minus size={18} className="text-muted/50" />
											)}
										</td>
										<td className="p-4">
											{comp.loyalty ? (
												<CheckCircle2 size={18} className="text-success" />
											) : (
												<Minus size={18} className="text-muted/50" />
											)}
										</td>
										<td className="p-4">
											{comp.multi ? (
												<CheckCircle2 size={18} className="text-success" />
											) : (
												<Minus size={18} className="text-muted/50" />
											)}
										</td>
										<td className="p-4">
											{comp.lingual ? (
												<CheckCircle2 size={18} className="text-success" />
											) : (
												<Minus size={18} className="text-muted/50" />
											)}
										</td>
										<td className="p-4">
											{comp.ledger ? (
												<CheckCircle2 size={18} className="text-success" />
											) : (
												<Minus size={18} className="text-muted/50" />
											)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
			</section>

			{/* ── Testimonials ─────────────────────────────── */}
			<section className="border-t border-ui-border">
				<div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
					<div className="text-center">
						<p className="text-sm font-black uppercase tracking-[0.2em] text-primary">
							Early Testing
						</p>
						<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">
							Trusted by early adopters
						</h2>
						<p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted">
							We're quietly testing Jiko with some of the busiest spots in town.
							Here's what they have to say about the experience.
						</p>
					</div>

					<div className="mt-14 grid gap-6 sm:grid-cols-3">
						{testimonials.map((test) => (
							<div
								key={test.id}
								className="rounded-ui border border-ui-border bg-surface p-6 shadow-sm"
							>
								<p className="text-sm leading-6 text-foreground italic">
									"{test.quote}"
								</p>
								<div className="mt-6 flex items-center gap-3">
									<img
										src={diceBearAvatar(test.initials)}
										alt="Avatar"
										className="size-10 rounded-full border-2 border-surface bg-surface-muted shadow-sm"
									/>
									<div>
										<p className="text-sm font-black">{test.author}</p>
										<p className="text-xs text-muted font-semibold">
											{test.type}
										</p>
									</div>
								</div>
							</div>
						))}
					</div>
				</div>
			</section>

			{/* ── Static Blog / Guide Section ──────────────── */}
			<section className="border-t border-ui-border bg-surface-muted">
				<div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
					<div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
						<div>
							<p className="text-sm font-black uppercase tracking-[0.2em] text-primary">
								Resources
							</p>
							<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">
								Restaurant Insights
							</h2>
						</div>
					</div>

					<div className="mt-12">
						<Link
							to="/static-blog"
							className="group block rounded-ui border border-ui-border bg-surface p-8 shadow-sm transition-all hover:border-ui-border-strong hover:shadow-md max-w-3xl"
						>
							<div className="flex items-center gap-2 mb-4">
								<span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
									Market Analysis
								</span>
								<span className="text-xs font-semibold text-muted">
									July 29, 2026
								</span>
							</div>
							<h3 className="text-2xl font-black group-hover:text-primary transition-colors">
								Beyond the basic register: Why East African restaurants are
								switching to Jiko
							</h3>
							<p className="mt-4 text-base leading-7 text-muted line-clamp-3">
								A deep dive into why generic POS systems fail in East Africa,
								and why Jiko is the ultimate operating system for modern
								restaurants in Somalia. We explore the limitations of global
								ERPs and basic cloud tools.
							</p>
							<div className="mt-6 flex items-center gap-2 text-sm font-black text-primary">
								Read full article{' '}
								<span className="transition-transform group-hover:translate-x-1">
									→
								</span>
							</div>
						</Link>
					</div>
				</div>
			</section>

			{/* ── CTA Banner ───────────────────────────────── */}
			<section className="border-t border-ui-border bg-secondary">
				<div className="marketing-aurora pointer-events-none absolute inset-0 opacity-20" />
				<div className="relative mx-auto max-w-4xl px-5 py-20 text-center sm:px-8 sm:py-28">
					<div className="mx-auto inline-flex size-14 items-center justify-center rounded-ui bg-white/10 text-white shadow-lg backdrop-blur">
						<UtensilsCrossed size={24} />
					</div>
					<h2 className="mt-6 font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">
						Ready to modernize your restaurant?
					</h2>
					<p className="mx-auto mt-4 max-w-xl text-base leading-7 text-white/80">
						Join the waitlist today and be among the first to experience the
						complete Jiko platform — built Somali-first, for restaurants
						everywhere.
					</p>

					<div className="mx-auto mt-10 max-w-md bg-white p-2 rounded-ui shadow-2xl">
						<WaitlistForm compact />
					</div>
				</div>
			</section>

			<MarketingFooter />
		</div>
	);
}
