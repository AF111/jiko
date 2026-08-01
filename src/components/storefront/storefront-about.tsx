import { Link } from '@tanstack/react-router';
import { motion } from 'framer-motion';
import {
	Building2,
	Clock3,
	ExternalLink,
	Globe,
	Mail,
	MapPin,
	MessageCircle,
	Phone,
	UtensilsCrossed,
} from 'lucide-react';
import type { getPublicRestaurant } from '#/data/restaurants.functions';
import {
	openingHourDays,
	openingHoursLabel,
	openingStateAt,
} from '#/lib/opening-hours';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

type PublicRestaurant = NonNullable<
	Awaited<ReturnType<typeof getPublicRestaurant>>
>;
type PublicBranch = PublicRestaurant['branches'][number];

export function StorefrontAbout({
	restaurant,
}: {
	restaurant: PublicRestaurant;
}) {
	return restaurant.storefrontStyle === 'market' ? (
		<MarketAbout restaurant={restaurant} />
	) : (
		<ShowcaseAbout restaurant={restaurant} />
	);
}

function ShowcaseAbout({ restaurant }: { restaurant: PublicRestaurant }) {
	return (
		<div className="mx-auto max-w-6xl px-4 py-6 pb-20 sm:py-8">
			<motion.section
				initial={{ opacity: 0, y: 14 }}
				whileInView={{ opacity: 1, y: 0 }}
				viewport={{ once: true }}
				className="grid gap-6 rounded-ui border border-ui-border bg-surface p-5 shadow-sm sm:p-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(17rem,.6fr)] lg:items-start"
			>
				<AboutCopy restaurant={restaurant} />
				<div className="border-t border-ui-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
					<ContactDetails restaurant={restaurant} />
				</div>
			</motion.section>
			<Locations
				restaurant={restaurant}
				className="mt-6 grid gap-4 lg:grid-cols-2"
			/>
			<PoweredBy />
		</div>
	);
}

function MarketAbout({ restaurant }: { restaurant: PublicRestaurant }) {
	return (
		<div className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6 sm:pt-12 lg:px-10">
			<motion.section
				initial={{ opacity: 0, y: 14 }}
				whileInView={{ opacity: 1, y: 0 }}
				viewport={{ once: true }}
				className="grid gap-8 border-b border-ui-border pb-10 lg:grid-cols-[minmax(14rem,.55fr)_minmax(0,1.45fr)] lg:gap-14"
			>
				<div>
					<p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand">
						<UtensilsCrossed size={14} />
						{m.about_us()}
					</p>
					<h2 className="mt-4 font-display text-4xl font-bold leading-tight sm:text-5xl">
						{restaurant.name}
					</h2>
				</div>
				<p className="whitespace-pre-wrap text-lg leading-8 text-muted sm:text-xl sm:leading-9">
					{restaurant.description || m.welcome_restaurant()}
				</p>
			</motion.section>

			<section className="grid gap-8 border-b border-ui-border py-10 lg:grid-cols-[minmax(14rem,.55fr)_minmax(0,1.45fr)] lg:gap-14">
				<div>
					<p className="text-xs font-bold uppercase tracking-widest text-brand">
						{m.contact()}
					</p>
					<p className="mt-3 text-sm leading-6 text-muted">
						{restaurant.primaryBranch?.name}
					</p>
				</div>
				<div className="grid gap-2 sm:grid-cols-2">
					<ContactDetails restaurant={restaurant} cards />
				</div>
			</section>

			<Locations
				restaurant={restaurant}
				className="mt-6 grid gap-4 xl:grid-cols-2"
				market
			/>
			<PoweredBy />
		</div>
	);
}

function AboutCopy({ restaurant }: { restaurant: PublicRestaurant }) {
	return (
		<div>
			<p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-brand">
				<UtensilsCrossed size={14} />
				{m.about_us()}
			</p>
			<h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
				{restaurant.name}
			</h2>
			<p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-muted sm:text-base">
				{restaurant.description || m.welcome_restaurant()}
			</p>
		</div>
	);
}

function ContactDetails({
	restaurant,
	cards = false,
}: {
	restaurant: PublicRestaurant;
	cards?: boolean;
}) {
	return (
		<>
			{!cards && <h3 className="text-sm font-bold">{m.contact()}</h3>}
			<div className={cards ? 'contents' : 'mt-3 space-y-1'}>
				{restaurant.address && (
					<Contact
						icon={<MapPin size={17} />}
						label={m.address()}
						value={restaurant.address}
						card={cards}
					/>
				)}
				{restaurant.phone && (
					<Contact
						icon={<Phone size={17} />}
						label={m.phone()}
						value={restaurant.phone}
						href={`tel:${restaurant.phone}`}
						card={cards}
					/>
				)}
				{restaurant.email && (
					<Contact
						icon={<Mail size={17} />}
						label={m.email()}
						value={restaurant.email}
						href={`mailto:${restaurant.email}`}
						card={cards}
					/>
				)}
				{restaurant.website && (
					<Contact
						icon={<Globe size={17} />}
						label={m.website()}
						value={m.visit_website()}
						href={restaurant.website}
						external
						card={cards}
					/>
				)}
				{restaurant.helpChannels.map((channel) => (
					<Contact
						key={channel.id}
						icon={
							channel.type === 'whatsapp' ? (
								<MessageCircle size={17} />
							) : (
								<Phone size={17} />
							)
						}
						label={
							channel.label ||
							(channel.type === 'whatsapp'
								? m.message_on_whatsapp()
								: m.call_restaurant())
						}
						value={channel.value}
						href={channel.href}
						external={channel.type === 'whatsapp'}
						card={cards}
					/>
				))}
			</div>
		</>
	);
}

function Locations({
	restaurant,
	className,
	market = false,
}: {
	restaurant: PublicRestaurant;
	className: string;
	market?: boolean;
}) {
	const showBranchNames = restaurant.branches.length > 1;
	return (
		<motion.section
			initial={{ opacity: 0, y: 14 }}
			whileInView={{ opacity: 1, y: 0 }}
			viewport={{ once: true }}
			className="mt-8"
		>
			<div className="mb-4 flex items-center gap-2">
				<Building2 size={18} className="text-brand" />
				<h2 className="font-display text-xl font-bold">
					{showBranchNames ? m.locations() : m.opening_hours()}
				</h2>
			</div>
			<div className={className}>
				{restaurant.branches.map((branch) => (
					<BranchCard
						key={branch.id}
						branch={branch}
						restaurantSlug={restaurant.slug}
						market={market}
						showBranchName={showBranchNames}
					/>
				))}
			</div>
		</motion.section>
	);
}

function BranchCard({
	branch,
	restaurantSlug,
	market,
	showBranchName,
}: {
	branch: PublicBranch;
	restaurantSlug: string;
	market: boolean;
	showBranchName: boolean;
}) {
	const openState = openingStateAt(branch.openingHours, branch.timeZone);
	return (
		<article
			className={`overflow-hidden border border-ui-border bg-surface ${
				market ? 'rounded-ui shadow-none' : 'rounded-ui shadow-sm'
			}`}
		>
			<div className="flex items-start justify-between gap-4 border-b border-ui-border p-5">
				<div className="min-w-0">
					{showBranchName && (
						<h3
							className={
								market ? 'font-display text-xl font-bold' : 'font-bold'
							}
						>
							{branch.name}
						</h3>
					)}
					<p className="mt-1.5 flex items-start gap-2 text-sm leading-5 text-muted">
						<MapPin size={15} className="mt-0.5 shrink-0 text-brand" />
						<span>{branch.address || m.address()}</span>
					</p>
					{branch.phone && (
						<a
							href={`tel:${branch.phone}`}
							className="mt-2 flex items-center gap-2 text-sm font-semibold text-muted hover:text-brand"
						>
							<Phone size={15} className="text-brand" />
							{branch.phone}
						</a>
					)}
				</div>
				<span
					className={`inline-flex shrink-0 items-center gap-1.5 rounded-ui px-2.5 py-1 text-xs font-bold ${
						openState.isOpen
							? 'bg-success-tint text-success'
							: 'bg-surface-muted text-muted'
					}`}
				>
					<Clock3 size={13} />
					{openState.isOpen ? m.open_now() : m.closed_now()}
				</span>
			</div>
			<div className="grid gap-x-6 px-5 py-3 sm:grid-cols-2">
				{openingHourDays.map((day, index) => (
					<div
						key={day}
						className="flex items-center justify-between gap-4 border-b border-ui-border py-2 text-xs last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0"
					>
						<span className="font-semibold">
							{new Intl.DateTimeFormat(getLocale(), {
								weekday: 'long',
							}).format(new Date(Date.UTC(2024, 0, index + 1)))}
						</span>
						<span className="tabular-nums text-muted">
							{branch.openingHours[day].closed
								? m.closed()
								: openingHoursLabel(
										branch.openingHours[day],
										branch.timeFormat,
										getLocale(),
									)}
						</span>
					</div>
				))}
			</div>
			<Link
				to="/r/$restaurantSlug/menu"
				params={{ restaurantSlug }}
				search={{ branch: branch.slug }}
				className="flex h-11 items-center justify-center gap-2 border-t border-ui-border bg-surface-muted text-sm font-bold text-brand transition hover:bg-info-tint"
			>
				{m.open_menu()}
			</Link>
		</article>
	);
}

function Contact({
	icon,
	label,
	value,
	href,
	external,
	card = false,
}: {
	icon: React.ReactNode;
	label: string;
	value: string;
	href?: string;
	external?: boolean;
	card?: boolean;
}) {
	const content = (
		<>
			<span className="grid size-9 place-items-center rounded-ui bg-info-tint text-brand">
				{icon}
			</span>
			<span className="min-w-0 flex-1">
				<span className="block text-xs font-semibold text-muted">{label}</span>
				<span className="mt-0.5 flex items-center gap-1 truncate text-sm font-semibold">
					{value}
					{external && <ExternalLink size={12} />}
				</span>
			</span>
		</>
	);
	const className = `flex items-center gap-3 rounded-ui transition hover:bg-surface-muted ${
		card ? 'border border-ui-border bg-surface p-4' : 'p-2'
	}`;
	return href ? (
		<a
			href={href}
			target={external ? '_blank' : undefined}
			rel={external ? 'noreferrer' : undefined}
			className={className}
		>
			{content}
		</a>
	) : (
		<div className={className}>{content}</div>
	);
}

function PoweredBy() {
	return (
		<p className="mt-10 text-center text-xs text-muted">
			{m.powered_by()}{' '}
			<Link to="/" className="font-bold text-brand">
				Jiko
			</Link>
		</p>
	);
}
