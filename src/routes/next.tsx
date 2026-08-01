import { createFileRoute, Link } from '@tanstack/react-router';
import {
	ArrowRight,
	BadgeCheck,
	BarChart3,
	BellRing,
	BookOpenCheck,
	Boxes,
	Check,
	ChefHat,
	CircleDollarSign,
	Clock3,
	Code2,
	CreditCard,
	HeartHandshake,
	Languages,
	PackageCheck,
	ReceiptText,
	RefreshCw,
	ShieldCheck,
	ShoppingBag,
	Sparkles,
	Store,
	TabletSmartphone,
	TrendingUp,
	UsersRound,
	UtensilsCrossed,
	WalletCards,
	X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { MarketingFooter } from '#/components/marketing/marketing-shell';

const description =
	'Jiko brings your counter, kitchen, online orders, stock, customers, staff and reports into one restaurant platform built for Somali teams.';

export const Route = createFileRoute('/next')({
	head: () => ({
		meta: [
			{ title: 'Jiko — Run your whole restaurant from one place' },
			{ name: 'description', content: description },
			{
				name: 'keywords',
				content:
					'restaurant POS Somalia, restaurant management Mogadishu, kitchen display, online ordering, EVC Plus POS, eDahab POS, restaurant inventory',
			},
			{ name: 'robots', content: 'index, follow' },
			{ property: 'og:type', content: 'website' },
			{ property: 'og:site_name', content: 'Jiko' },
			{
				property: 'og:title',
				content: 'Jiko — Run your whole restaurant from one place',
			},
			{ property: 'og:description', content: description },
			{ name: 'twitter:card', content: 'summary_large_image' },
			{
				name: 'twitter:title',
				content: 'Jiko — Run your whole restaurant from one place',
			},
			{ name: 'twitter:description', content: description },
		],
		links: [{ rel: 'canonical', href: 'https://jiko.so/next' }],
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
						audienceType: 'Restaurants, cafés and food businesses',
					},
					offers: {
						'@type': 'Offer',
						price: '0',
						priceCurrency: 'USD',
						description: 'Get started free',
					},
				}),
			},
		],
	}),
	component: NextLandingPage,
});

const featureGroups = [
	{
		icon: TabletSmartphone,
		title: 'Sell without slowing down',
		description:
			'A fast counter built for a busy lunch rush, with dine-in, takeaway and delivery orders in one flow.',
		points: [
			'Cash, EVC Plus, eDahab and split payments',
			'Tables, floors, held orders and quick reprints',
			'Cashier sessions and end-of-shift counting',
		],
		accent: 'bg-primary text-white',
	},
	{
		icon: ChefHat,
		title: 'Keep the kitchen in sync',
		description:
			'Orders move from the counter to a clear kitchen screen, so the team always knows what is cooking and what is ready.',
		points: [
			'To cook, cooking, ready and served stages',
			'Kitchen and customer-facing displays',
			'Scheduled orders and clear preparation notes',
		],
		accent: 'bg-secondary text-white',
	},
	{
		icon: ShoppingBag,
		title: 'Take orders beyond the counter',
		description:
			'Give customers a polished digital menu, online checkout and a place to follow every order.',
		points: [
			'Mobile-friendly menu for every location',
			'Verified customer accounts and order history',
			'Discount codes, loyalty points and store credit',
		],
		accent: 'bg-success text-white',
	},
	{
		icon: Boxes,
		title: 'Know what you have',
		description:
			'See stock by location and stop finding out too late that a best seller has run out.',
		points: [
			'Branch-level stock and availability',
			'Low-stock visibility and item options',
			'Menu categories, images and branch pricing',
		],
		accent: 'bg-info text-white',
	},
	{
		icon: BarChart3,
		title: 'See the real business',
		description:
			'Turn every sale and expense into a clear view of revenue, costs and operating performance.',
		points: [
			'Sales, tax, discounts and payment reports',
			'Expense tracking with receipt uploads',
			'Daily, branch and cashier performance',
		],
		accent: 'bg-neutral-900 text-white',
	},
	{
		icon: ShieldCheck,
		title: 'Grow with control',
		description:
			'Give each person the access they need while owners keep a complete view across every location.',
		points: [
			'Cashier, manager and administrator roles',
			'Multi-branch controls and live notifications',
			'A searchable trail of important changes',
		],
		accent: 'bg-[#b65f55] text-white',
	},
] as const;

const capabilityStrip = [
	{ icon: Store, label: 'Multi-location' },
	{ icon: Languages, label: 'English & Somali' },
	{ icon: WalletCards, label: 'Local payments' },
	{ icon: UsersRound, label: 'Customer loyalty' },
	{ icon: Code2, label: 'Connected API' },
	{ icon: BellRing, label: 'Live alerts' },
] as const;

type ComparisonStatus = 'documented' | 'general' | 'not-listed' | 'coming-soon';

const comparisonRows: {
	label: string;
	values: Record<
		| 'jiko'
		| 'rukun'
		| 'somaliPos'
		| 'makhal'
		| 'sostec'
		| 'superPos'
		| 'sameSoft'
		| 'odoo',
		ComparisonStatus
	>;
}[] = [
	{
		label: 'Built around restaurant service',
		values: {
			jiko: 'documented',
			rukun: 'documented',
			somaliPos: 'general',
			makhal: 'general',
			sostec: 'documented',
			superPos: 'documented',
			sameSoft: 'general',
			odoo: 'documented',
		},
	},
	{
		label: 'Kitchen workflow or kitchen tickets',
		values: {
			jiko: 'documented',
			rukun: 'not-listed',
			somaliPos: 'not-listed',
			makhal: 'not-listed',
			sostec: 'documented',
			superPos: 'general',
			sameSoft: 'not-listed',
			odoo: 'documented',
		},
	},
	{
		label: 'Tables and floor-plan service',
		values: {
			jiko: 'documented',
			rukun: 'not-listed',
			somaliPos: 'not-listed',
			makhal: 'not-listed',
			sostec: 'not-listed',
			superPos: 'documented',
			sameSoft: 'not-listed',
			odoo: 'documented',
		},
	},
	{
		label: 'Customer online or QR ordering',
		values: {
			jiko: 'documented',
			rukun: 'not-listed',
			somaliPos: 'not-listed',
			makhal: 'documented',
			sostec: 'not-listed',
			superPos: 'documented',
			sameSoft: 'not-listed',
			odoo: 'documented',
		},
	},
	{
		label: 'Inventory and stock control',
		values: {
			jiko: 'documented',
			rukun: 'documented',
			somaliPos: 'documented',
			makhal: 'documented',
			sostec: 'documented',
			superPos: 'documented',
			sameSoft: 'general',
			odoo: 'documented',
		},
	},
	{
		label: 'Multi-location controls',
		values: {
			jiko: 'documented',
			rukun: 'not-listed',
			somaliPos: 'general',
			makhal: 'not-listed',
			sostec: 'documented',
			superPos: 'documented',
			sameSoft: 'not-listed',
			odoo: 'documented',
		},
	},
	{
		label: 'Loyalty and customer credit',
		values: {
			jiko: 'documented',
			rukun: 'not-listed',
			somaliPos: 'documented',
			makhal: 'not-listed',
			sostec: 'general',
			superPos: 'coming-soon',
			sameSoft: 'not-listed',
			odoo: 'documented',
		},
	},
	{
		label: 'Somali mobile-payment support',
		values: {
			jiko: 'documented',
			rukun: 'not-listed',
			somaliPos: 'documented',
			makhal: 'documented',
			sostec: 'not-listed',
			superPos: 'not-listed',
			sameSoft: 'not-listed',
			odoo: 'not-listed',
		},
	},
	{
		label: 'Permissions and activity controls',
		values: {
			jiko: 'documented',
			rukun: 'not-listed',
			somaliPos: 'documented',
			makhal: 'not-listed',
			sostec: 'general',
			superPos: 'documented',
			sameSoft: 'not-listed',
			odoo: 'documented',
		},
	},
	{
		label: 'API or published integration path',
		values: {
			jiko: 'documented',
			rukun: 'not-listed',
			somaliPos: 'not-listed',
			makhal: 'documented',
			sostec: 'not-listed',
			superPos: 'general',
			sameSoft: 'general',
			odoo: 'documented',
		},
	},
];

const comparisonProducts = [
	{ key: 'jiko', name: 'Jiko' },
	{ key: 'rukun', name: 'RukunPOS' },
	{ key: 'somaliPos', name: 'SomaliPOS' },
	{ key: 'makhal', name: 'Makhal' },
	{ key: 'sostec', name: 'SOSTEC' },
	{ key: 'superPos', name: 'SuperPOS' },
	{ key: 'sameSoft', name: 'SameSoft' },
	{ key: 'odoo', name: 'Odoo' },
] as const;

const competitorResearch = [
	{
		name: 'SOSTEC',
		product: 'eDURDUR + Deegaan',
		finding:
			'eDURDUR is publicly positioned for retail inventory, finance and POS. SOSTEC’s separate Deegaan product is the restaurant-specific offer, listing automated kitchen orders, recipes, billing, inventory and HR.',
		href: 'https://deegaan.sostec.so/',
	},
	{
		name: 'SuperPOS',
		product: 'Restaurant & café POS',
		finding:
			'Publishes tables, QR ordering, reporting, expenses, inventory, tracked actions and optional multi-branch tools. Loyalty, kiosk and Rikaab/Geeye connections are marked as coming soon.',
		href: 'https://superpos.so/',
	},
	{
		name: 'SameSoft',
		product: 'General business software',
		finding:
			'Publishes POS and client/server development, broad accounting modules and an inventory system. Its site does not currently document a restaurant kitchen, table or online-order workflow.',
		href: 'https://samesoftware.com/',
	},
	{
		name: 'Odoo',
		product: 'Global business suite',
		finding:
			'The deepest global suite in this set: restaurant floors, tables, kitchen preparation, split bills, QR ordering, loyalty, inventory and delivery integrations. Somali payments and local onboarding are not publicly listed.',
		href: 'https://www.odoo.com/documentation/19.0/applications/sales/point_of_sale/restaurant.html',
	},
	{
		name: 'RukunPOS',
		product: 'Local retail & restaurant POS',
		finding:
			'Publicly lists sales, inventory, receipts and daily reporting for retail and restaurants. Detailed kitchen, table, loyalty and online-order flows are not yet published.',
		href: 'https://www.rukun.com.so/',
	},
	{
		name: 'SomaliPOS',
		product: 'Localized UltimatePOS',
		finding:
			'Strong general-business coverage: billing, stock, credit, suppliers, reports, roles, multiple businesses and mobile payments. Restaurant kitchen and table workflows are not publicly detailed.',
		href: 'https://somalipos.com/',
	},
	{
		name: 'Makhal',
		product: 'Mobile POS & commerce',
		finding:
			'Publishes POS, stock, ecommerce, delivery management, finance, HR, promotions, APIs and setup for EVC, ZAAD, SAHAL and M-Pesa. It is broader than a restaurant service system.',
		href: 'https://makhal.so/',
	},
] as const;

const sampleSalesBars = [
	{ period: '8am', height: 35 },
	{ period: '9am', height: 55 },
	{ period: '10am', height: 42 },
	{ period: '11am', height: 78 },
	{ period: '12pm', height: 58 },
	{ period: '1pm', height: 88 },
	{ period: '2pm', height: 70 },
] as const;

const operatorVoices = [
	{
		quote:
			'I want one screen that shows the counter, kitchen and every branch—without chasing updates in group chats.',
		role: 'Multi-location restaurant operator',
		location: 'Mogadishu',
	},
	{
		quote:
			'My cashier should learn the system in one shift, and I should still know exactly what happened at closing.',
		role: 'Independent café owner',
		location: 'Hargeisa',
	},
	{
		quote:
			'Online orders should arrive in the same kitchen flow as counter orders. The team should not have to copy anything.',
		role: 'Fast-casual manager',
		location: 'Garowe',
	},
] as const;

const demoActivity = [
	{
		place: 'Mogadishu',
		action: 'Lunch order moved to ready',
		icon: ChefHat,
		color: 'text-primary bg-danger-tint',
	},
	{
		place: 'Hargeisa',
		action: 'Low-stock item flagged for the manager',
		icon: PackageCheck,
		color: 'text-secondary bg-ui-tint',
	},
	{
		place: 'Garowe',
		action: 'Returning guest earned loyalty points',
		icon: HeartHandshake,
		color: 'text-success bg-success-tint',
	},
	{
		place: 'Bosaso',
		action: 'Register closed and balanced',
		icon: BookOpenCheck,
		color: 'text-info bg-info-tint',
	},
	{
		place: 'Kismayo',
		action: 'Online order reached the kitchen',
		icon: ShoppingBag,
		color: 'text-primary bg-danger-tint',
	},
] as const;

function StartFreeLink({
	children = 'Get started free',
	className = '',
}: {
	children?: React.ReactNode;
	className?: string;
}) {
	return (
		<Link
			to="/login"
			className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-ui bg-secondary px-6 text-sm font-black text-white shadow-lg shadow-secondary/20 transition hover:-translate-y-0.5 hover:bg-brand-dark ${className}`}
		>
			{children} <ArrowRight size={17} />
		</Link>
	);
}

function ComparisonValue({ value }: { value: ComparisonStatus }) {
	if (value === 'documented')
		return (
			<span className="inline-flex items-center gap-1.5 font-bold text-success">
				<Check size={16} /> Documented
			</span>
		);
	if (value === 'general')
		return (
			<span className="inline-flex items-center gap-1.5 font-bold text-amber-700">
				<RefreshCw size={14} /> General tools
			</span>
		);
	if (value === 'coming-soon')
		return (
			<span className="inline-flex items-center gap-1.5 font-bold text-info">
				<Clock3 size={14} /> Coming soon
			</span>
		);
	return (
		<span className="inline-flex items-center gap-1.5 text-muted">
			<X size={14} /> Not publicly listed
		</span>
	);
}

function ProductPreview() {
	const [active, setActive] = useState(0);
	useEffect(() => {
		const interval = window.setInterval(() => {
			setActive((current) => (current + 1) % demoActivity.length);
		}, 3600);
		return () => window.clearInterval(interval);
	}, []);
	const item = demoActivity[active];
	const Icon = item.icon;
	return (
		<div className="relative mx-auto max-w-xl">
			<div className="absolute -inset-8 rounded-full bg-primary/15 blur-3xl" />
			<div className="relative overflow-hidden rounded-[1.75rem] border border-white/60 bg-neutral-950 p-2 shadow-2xl shadow-secondary/25">
				<div className="rounded-[1.35rem] bg-[#f8f5f0] p-4 text-neutral-950 sm:p-6">
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-2">
							<span className="grid size-9 place-items-center rounded-xl bg-secondary text-white">
								<UtensilsCrossed size={17} />
							</span>
							<div>
								<p className="text-sm font-black">Today at Jiko</p>
								<p className="text-[11px] font-semibold text-neutral-500">
									Restaurant overview
								</p>
							</div>
						</div>
						<span className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-black text-emerald-800">
							<span className="size-1.5 rounded-full bg-emerald-500" /> Live
						</span>
					</div>
					<div className="mt-5 grid grid-cols-3 gap-2">
						{[
							['Orders', '84', TrendingUp],
							['Cooking', '7', ChefHat],
							['Ready', '3', BadgeCheck],
						].map(([label, value, MetricIcon]) => (
							<div
								key={String(label)}
								className="rounded-xl border border-neutral-200 bg-white p-3"
							>
								<MetricIcon size={14} className="text-secondary" />
								<p className="mt-3 text-xl font-black">{String(value)}</p>
								<p className="text-[10px] font-bold text-neutral-500">
									{String(label)}
								</p>
							</div>
						))}
					</div>
					<div className="mt-3 grid gap-3 sm:grid-cols-[1.25fr_.75fr]">
						<div className="rounded-xl border border-neutral-200 bg-white p-4">
							<div className="flex items-center justify-between">
								<p className="text-xs font-black">Kitchen flow</p>
								<span className="text-[10px] font-bold text-neutral-400">
									Right now
								</span>
							</div>
							<div className="mt-4 space-y-2">
								{[
									['#1042', '2 items', 'Cooking', 'bg-amber-400'],
									['#1041', '4 items', 'Ready', 'bg-emerald-500'],
									['#1040', '1 item', 'To cook', 'bg-primary'],
								].map(([order, count, state, color]) => (
									<div
										key={order}
										className="flex items-center gap-3 rounded-lg bg-neutral-50 p-2.5"
									>
										<span className={`size-2 rounded-full ${color}`} />
										<span className="font-mono text-xs font-black">
											{order}
										</span>
										<span className="flex-1 text-[10px] font-semibold text-neutral-500">
											{count}
										</span>
										<span className="text-[10px] font-black">{state}</span>
									</div>
								))}
							</div>
						</div>
						<div className="rounded-xl bg-secondary p-4 text-white">
							<BarChart3 size={17} />
							<p className="mt-8 text-2xl font-black">$1,284</p>
							<p className="mt-1 text-[10px] font-bold text-white/70">
								Today’s sample sales
							</p>
							<div className="mt-4 flex h-12 items-end gap-1">
								{sampleSalesBars.map(({ period, height }) => (
									<span
										key={period}
										className="flex-1 rounded-t bg-white/60"
										style={{ height: `${height}%` }}
									/>
								))}
							</div>
						</div>
					</div>
				</div>
			</div>
			<div className="relative -mt-5 ml-auto mr-3 max-w-sm rounded-2xl border border-ui-border bg-surface p-3 shadow-xl sm:mr-8">
				<div className="flex items-center gap-3" aria-live="polite">
					<span
						className={`grid size-10 shrink-0 place-items-center rounded-xl ${item.color}`}
					>
						<Icon size={18} />
					</span>
					<div className="min-w-0">
						<p className="truncate text-xs font-black">{item.action}</p>
						<p className="mt-0.5 text-[10px] font-semibold text-muted">
							{item.place} · sample activity just now
						</p>
					</div>
				</div>
				<div className="mt-2 flex gap-1">
					{demoActivity.map((activity, index) => (
						<button
							key={activity.place}
							type="button"
							aria-label={`Show sample activity ${index + 1}`}
							onClick={() => setActive(index)}
							className={`h-1 flex-1 rounded-full transition ${
								active === index ? 'bg-secondary' : 'bg-ui-border'
							}`}
						/>
					))}
				</div>
			</div>
		</div>
	);
}

function NextLandingPage() {
	return (
		<div className="min-h-screen overflow-hidden bg-canvas text-foreground">
			<header className="relative z-40 border-b border-ui-border/70 bg-canvas/90 backdrop-blur">
				<div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
					<Link
						to="/next"
						className="flex items-center gap-2.5 text-xl font-black"
					>
						<span className="grid size-10 place-items-center rounded-xl bg-secondary text-white shadow-lg shadow-secondary/20">
							<UtensilsCrossed size={19} />
						</span>
						Jiko
					</Link>
					<nav className="hidden items-center gap-7 text-sm font-bold text-muted md:flex">
						<a href="#features" className="transition hover:text-foreground">
							Features
						</a>
						<a href="#compare" className="transition hover:text-foreground">
							Compare
						</a>
						<a
							href="#integrations"
							className="transition hover:text-foreground"
						>
							Integrations
						</a>
					</nav>
					<div className="flex items-center gap-2">
						<Link
							to="/login"
							className="hidden min-h-10 items-center px-3 text-sm font-black text-muted transition hover:text-foreground sm:inline-flex"
						>
							Sign in
						</Link>
						<StartFreeLink className="min-h-10 px-4">Start free</StartFreeLink>
					</div>
				</div>
			</header>

			<main>
				<section className="relative">
					<div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_20%,color-mix(in_srgb,var(--primary)_18%,transparent),transparent_30%),radial-gradient(circle_at_90%_25%,color-mix(in_srgb,var(--secondary)_17%,transparent),transparent_28%)]" />
					<div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[.92fr_1.08fr] lg:py-28">
						<div>
							<div className="inline-flex items-center gap-2 rounded-full border border-secondary/20 bg-surface px-3 py-1.5 text-xs font-black text-secondary shadow-sm">
								<Sparkles size={14} /> Built for the rhythm of Somali
								restaurants
							</div>
							<h1 className="mt-7 max-w-3xl font-display text-5xl font-bold leading-[.96] tracking-[-.045em] sm:text-7xl lg:text-[5rem]">
								One calm place to run your{' '}
								<span className="text-primary">whole restaurant.</span>
							</h1>
							<p className="mt-7 max-w-xl text-lg leading-8 text-muted sm:text-xl">
								From the first tap at the counter to the final daily report,
								Jiko keeps your team, kitchen, customers and locations moving
								together.
							</p>
							<div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
								<StartFreeLink />
								<a
									href="#product"
									className="inline-flex min-h-12 items-center justify-center gap-2 rounded-ui border border-ui-border bg-surface px-6 text-sm font-black transition hover:border-secondary"
								>
									See how it works <ArrowRight size={16} />
								</a>
							</div>
							<div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-bold text-muted">
								<span className="inline-flex items-center gap-1.5">
									<Check size={14} className="text-success" /> No waiting list
								</span>
								<span className="inline-flex items-center gap-1.5">
									<Check size={14} className="text-success" /> No card to start
								</span>
								<span className="inline-flex items-center gap-1.5">
									<Check size={14} className="text-success" /> Works in your
									browser
								</span>
							</div>
						</div>
						<ProductPreview />
					</div>
				</section>

				<section className="border-y border-ui-border bg-surface">
					<div className="mx-auto grid max-w-7xl grid-cols-2 gap-px bg-ui-border sm:grid-cols-3 lg:grid-cols-6">
						{capabilityStrip.map(({ icon: Icon, label }) => (
							<div
								key={label}
								className="flex items-center justify-center gap-2 bg-surface px-4 py-5 text-center text-xs font-black"
							>
								<Icon size={16} className="text-secondary" /> {label}
							</div>
						))}
					</div>
				</section>

				<section
					id="product"
					className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28"
				>
					<div className="grid gap-12 lg:grid-cols-[.8fr_1.2fr] lg:items-center">
						<div>
							<p className="text-xs font-black uppercase tracking-[.18em] text-primary">
								One connected shift
							</p>
							<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-6xl">
								No copying. No guessing. No missing ticket.
							</h2>
							<p className="mt-6 text-lg leading-8 text-muted">
								A counter order, an online order and a delivery order all land
								in the same flow. Cashiers move it forward, the kitchen marks it
								ready, and served stays final.
							</p>
						</div>
						<div className="grid gap-3 sm:grid-cols-4">
							{[
								['01', 'Order', ReceiptText, 'bg-danger-tint text-primary'],
								['02', 'Cooking', ChefHat, 'bg-amber-100 text-amber-800'],
								['03', 'Ready', BadgeCheck, 'bg-success-tint text-success'],
								['04', 'Served', Check, 'bg-secondary text-white'],
							].map(([number, label, Icon, color], index) => (
								<div key={String(label)} className="relative">
									<div className="rounded-2xl border border-ui-border bg-surface p-5 shadow-sm">
										<div
											className={`grid size-11 place-items-center rounded-xl ${color}`}
										>
											<Icon size={20} />
										</div>
										<p className="mt-7 text-[10px] font-black text-muted">
											STEP {String(number)}
										</p>
										<p className="mt-1 text-lg font-black">{String(label)}</p>
									</div>
									{index < 3 && (
										<ArrowRight
											className="absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 text-secondary sm:block"
											size={18}
										/>
									)}
								</div>
							))}
						</div>
					</div>
				</section>

				<section
					id="features"
					className="bg-neutral-950 py-20 text-white sm:py-28"
				>
					<div className="mx-auto max-w-7xl px-5 sm:px-8">
						<div className="max-w-3xl">
							<p className="text-xs font-black uppercase tracking-[.18em] text-primary">
								Everything your team needs
							</p>
							<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-6xl">
								Your restaurant, finally on the same page.
							</h2>
							<p className="mt-5 text-lg leading-8 text-neutral-400">
								Easy at the counter. Clear in the kitchen. Powerful when the
								owner needs the full picture.
							</p>
						</div>
						<div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
							{featureGroups.map(
								({ icon: Icon, title, description, points, accent }) => (
									<article
										key={title}
										className="rounded-3xl border border-white/10 bg-white/[.055] p-6 transition hover:-translate-y-1 hover:border-white/20 hover:bg-white/[.075]"
									>
										<span
											className={`grid size-12 place-items-center rounded-2xl ${accent}`}
										>
											<Icon size={21} />
										</span>
										<h3 className="mt-7 text-xl font-black">{title}</h3>
										<p className="mt-3 text-sm leading-6 text-neutral-400">
											{description}
										</p>
										<ul className="mt-6 space-y-3">
											{points.map((point) => (
												<li
													key={point}
													className="flex gap-2.5 text-xs font-bold text-neutral-200"
												>
													<Check
														size={15}
														className="mt-0.5 shrink-0 text-success"
													/>
													{point}
												</li>
											))}
										</ul>
									</article>
								),
							)}
						</div>
					</div>
				</section>

				<section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
					<div className="rounded-[2rem] bg-secondary px-6 py-10 text-white sm:px-10 lg:grid lg:grid-cols-[.85fr_1.15fr] lg:items-center lg:gap-12 lg:px-14 lg:py-14">
						<div>
							<div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-black">
								<CircleDollarSign size={15} /> Built for local checkout
							</div>
							<h2 className="mt-5 font-display text-4xl font-bold leading-tight">
								Payments your customers already use.
							</h2>
							<p className="mt-4 leading-7 text-white/75">
								Record cash, EVC Plus and eDahab cleanly, split a payment when
								needed, and close every register with confidence.
							</p>
						</div>
						<div className="mt-8 grid grid-cols-2 gap-3 lg:mt-0">
							{[
								['Cash', BanknoteIcon],
								['EVC Plus', TabletSmartphone],
								['eDahab', WalletCards],
								['Customer credit', CreditCard],
							].map(([label, Icon]) => (
								<div
									key={String(label)}
									className="rounded-2xl border border-white/15 bg-white/10 p-4"
								>
									<Icon size={19} />
									<p className="mt-5 text-sm font-black">{String(label)}</p>
								</div>
							))}
						</div>
					</div>
				</section>

				<section
					id="compare"
					className="border-y border-ui-border bg-surface py-20 sm:py-28"
				>
					<div className="mx-auto max-w-7xl px-5 sm:px-8">
						<div className="max-w-3xl">
							<p className="text-xs font-black uppercase tracking-[.18em] text-primary">
								Compare the fit
							</p>
							<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-6xl">
								General POS or restaurant operating system?
							</h2>
							<p className="mt-5 text-lg leading-8 text-muted">
								Somali businesses have more local software choices than ever.
								Jiko’s difference is connecting the guest, counter, kitchen and
								back office in one restaurant-first flow.
							</p>
							<p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold leading-6 text-amber-950">
								No reliable public market-share or active-installation dataset
								exists for Somalia, so this comparison does not invent a
								“most-used” ranking. It compares only claims we could verify on
								each provider’s current public website.
							</p>
						</div>
						<div className="mt-10 overflow-x-auto rounded-2xl border border-ui-border bg-canvas shadow-sm">
							<table className="w-full min-w-[1480px] border-collapse text-left text-sm">
								<thead>
									<tr className="border-b border-ui-border">
										<th className="sticky left-0 z-20 w-56 bg-canvas p-4 font-black">
											Capability
										</th>
										{comparisonProducts.map((product) => (
											<th
												key={product.key}
												className={`min-w-36 p-4 font-black ${
													product.key === 'jiko'
														? 'bg-secondary text-white'
														: 'text-foreground'
												}`}
											>
												{product.name}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{comparisonRows.map((row) => (
										<tr
											key={row.label}
											className="border-b border-ui-border last:border-0"
										>
											<th className="sticky left-0 z-10 bg-canvas p-4 text-xs font-black">
												{row.label}
											</th>
											{comparisonProducts.map((product) => (
												<td
													key={product.key}
													className={`p-4 text-xs ${
														product.key === 'jiko' ? 'bg-secondary/5' : ''
													}`}
												>
													<ComparisonValue value={row.values[product.key]} />
												</td>
											))}
										</tr>
									))}
								</tbody>
							</table>
						</div>
						<div className="mt-8 grid gap-3 md:grid-cols-2">
							{competitorResearch.map((competitor) => (
								<a
									key={competitor.name}
									href={competitor.href}
									target="_blank"
									rel="noreferrer"
									className="group rounded-2xl border border-ui-border bg-canvas p-5 transition hover:-translate-y-0.5 hover:border-secondary"
								>
									<div className="flex items-start justify-between gap-4">
										<div>
											<p className="font-black">{competitor.name}</p>
											<p className="mt-1 text-xs font-bold text-primary">
												{competitor.product}
											</p>
										</div>
										<ArrowRight
											size={16}
											className="mt-1 text-muted transition group-hover:text-secondary"
										/>
									</div>
									<p className="mt-4 text-sm leading-6 text-muted">
										{competitor.finding}
									</p>
								</a>
							))}
						</div>
						<p className="mt-4 max-w-4xl text-xs leading-5 text-muted">
							Research checked 31 July 2026. “Documented” means the provider
							publicly describes the capability; it is not a hands-on quality
							rating. “Not publicly listed” is not the same as “not available.”
							Plans, add-ons and implementation requirements vary—confirm them
							directly before purchasing.
						</p>
					</div>
				</section>

				<section
					id="integrations"
					className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28"
				>
					<div className="grid gap-10 lg:grid-cols-2 lg:items-center">
						<div>
							<span className="inline-flex items-center gap-2 rounded-full bg-danger-tint px-3 py-1.5 text-xs font-black text-primary">
								<Clock3 size={14} /> Coming soon
							</span>
							<h2 className="mt-5 font-display text-4xl font-bold tracking-tight sm:text-6xl">
								Delivery orders, without the retyping.
							</h2>
							<p className="mt-5 text-lg leading-8 text-muted">
								Planned connections with delivery marketplaces will bring
								incoming orders into the same Jiko kitchen flow, with menu and
								status updates moving back automatically.
							</p>
							<div className="mt-7 flex flex-wrap gap-3">
								{['Rikaab', 'Somtaana'].map((name) => (
									<div
										key={name}
										className="flex items-center gap-3 rounded-2xl border border-ui-border bg-surface px-5 py-4 shadow-sm"
									>
										<span className="grid size-9 place-items-center rounded-xl bg-secondary text-sm font-black text-white">
											{name[0]}
										</span>
										<div>
											<p className="font-black">{name}</p>
											<p className="text-[10px] font-bold text-muted">
												Planned integration
											</p>
										</div>
									</div>
								))}
							</div>
						</div>
						<div className="relative rounded-[2rem] border border-ui-border bg-surface-muted p-6 sm:p-9">
							<div className="absolute left-1/2 top-1/2 h-px w-1/2 -translate-y-1/2 bg-ui-border" />
							<div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-4">
								<div className="space-y-3">
									{['Rikaab', 'Somtaana'].map((name) => (
										<div
											key={name}
											className="rounded-xl border border-ui-border bg-surface p-3 text-xs font-black shadow-sm"
										>
											{name} order
										</div>
									))}
								</div>
								<span className="grid size-10 place-items-center rounded-full bg-primary text-white shadow-lg">
									<ArrowRight size={17} />
								</span>
								<div className="rounded-2xl bg-neutral-950 p-5 text-white shadow-xl">
									<ChefHat size={22} className="text-primary" />
									<p className="mt-5 font-black">One kitchen queue</p>
									<p className="mt-1 text-[10px] font-semibold text-neutral-400">
										No duplicate entry
									</p>
								</div>
							</div>
						</div>
					</div>
				</section>

				<section className="bg-[#f2e6dc] py-20 text-neutral-950 sm:py-28">
					<div className="mx-auto max-w-7xl px-5 sm:px-8">
						<div className="max-w-3xl">
							<p className="text-xs font-black uppercase tracking-[.18em] text-[#9b4037]">
								Built around operator feedback
							</p>
							<h2 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-6xl">
								What restaurant teams keep asking for.
							</h2>
							<p className="mt-4 text-sm leading-6 text-neutral-600">
								Representative feedback from product discovery, shown without
								customer names until published testimonials are approved.
							</p>
						</div>
						<div className="mt-10 grid gap-4 lg:grid-cols-3">
							{operatorVoices.map((voice, index) => (
								<figure
									key={voice.role}
									className="flex flex-col rounded-3xl bg-white p-7 shadow-sm"
								>
									<div className="flex items-center gap-2 text-xs font-black uppercase tracking-[.12em] text-[#9b4037]">
										<Sparkles size={15} /> Operator voice
									</div>
									<blockquote className="mt-7 flex-1 font-display text-2xl font-semibold leading-9">
										“{voice.quote}”
									</blockquote>
									<figcaption className="mt-8 flex items-center gap-3 border-t border-neutral-200 pt-5">
										<span className="grid size-10 place-items-center rounded-full bg-secondary text-sm font-black text-white">
											{index + 1}
										</span>
										<span>
											<span className="block text-sm font-black">
												{voice.role}
											</span>
											<span className="block text-xs font-semibold text-neutral-500">
												{voice.location}
											</span>
										</span>
									</figcaption>
								</figure>
							))}
						</div>
					</div>
				</section>

				<section className="relative overflow-hidden bg-neutral-950 py-20 text-white sm:py-28">
					<div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,color-mix(in_srgb,var(--primary)_25%,transparent),transparent_42%)]" />
					<div className="relative mx-auto max-w-4xl px-5 text-center sm:px-8">
						<span className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary text-white shadow-xl shadow-primary/20">
							<UtensilsCrossed size={24} />
						</span>
						<h2 className="mt-7 font-display text-5xl font-bold tracking-tight sm:text-7xl">
							Make the next shift your easiest one yet.
						</h2>
						<p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-neutral-400">
							Open your Jiko workspace, add your menu and bring the whole team
							into one clear flow.
						</p>
						<div className="mt-9 flex justify-center">
							<StartFreeLink className="bg-primary px-8 shadow-primary/20 hover:bg-[#e95d51]">
								Get started for free
							</StartFreeLink>
						</div>
						<p className="mt-4 text-xs font-bold text-neutral-500">
							No waitlist · No card to start · Set up in your browser
						</p>
					</div>
				</section>
			</main>
			<MarketingFooter />
		</div>
	);
}

function BanknoteIcon({ size = 19 }: { size?: number }) {
	return <CircleDollarSign size={size} />;
}
