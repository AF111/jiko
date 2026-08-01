import { Link } from '@tanstack/react-router';
import { motion, useScroll, useTransform } from 'framer-motion';
import { MapPin, UtensilsCrossed } from 'lucide-react';
import type { ReactNode } from 'react';
import ParaglideLocaleSwitcher from '#/components/locale-switcher';
import { ResponsiveImage } from '#/components/responsive-image';
import type { getPublicRestaurant } from '#/data/restaurants.functions';
import { responsiveImageSrcSet } from '#/lib/image-variants';
import { storefrontThemeStyle } from '#/lib/storefront-theme';
import { m } from '#/paraglide/messages';

type PublicRestaurant = NonNullable<
	Awaited<ReturnType<typeof getPublicRestaurant>>
>;

export function StorefrontShell({
	restaurant,
	branchSlug,
	aboutActive,
	menuActive,
	accountActive,
	children,
}: {
	restaurant: PublicRestaurant;
	branchSlug: string;
	aboutActive: boolean;
	menuActive: boolean;
	accountActive: boolean;
	children: ReactNode;
}) {
	return (
		<div
			style={storefrontThemeStyle({
				brandColor: restaurant.storefrontBrandColor,
				accentColor: restaurant.storefrontAccentColor,
			})}
		>
			{restaurant.storefrontStyle === 'market' ? (
				<MarketShell
					restaurant={restaurant}
					branchSlug={branchSlug}
					aboutActive={aboutActive}
					menuActive={menuActive}
					accountActive={accountActive}
				>
					{children}
				</MarketShell>
			) : (
				<ShowcaseShell
					restaurant={restaurant}
					branchSlug={branchSlug}
					aboutActive={aboutActive}
					menuActive={menuActive}
					accountActive={accountActive}
				>
					{children}
				</ShowcaseShell>
			)}
		</div>
	);
}

function ShowcaseShell({
	restaurant,
	branchSlug,
	aboutActive,
	menuActive,
	accountActive,
	children,
}: {
	restaurant: PublicRestaurant;
	branchSlug: string;
	aboutActive: boolean;
	menuActive: boolean;
	accountActive: boolean;
	children: ReactNode;
}) {
	const { scrollY } = useScroll();
	const heroScale = useTransform(scrollY, [0, 320], [1, 1.05]);
	const heroY = useTransform(scrollY, [0, 320], [0, 24]);
	return (
		<main className="min-h-screen bg-canvas text-foreground">
			<section className="relative h-64 overflow-hidden bg-brand-dark sm:h-72">
				{restaurant.coverUrl ? (
					<motion.img
						style={{ scale: heroScale, y: heroY }}
						src={restaurant.coverUrl}
						srcSet={responsiveImageSrcSet(restaurant.coverUrl)}
						sizes="100vw"
						alt=""
						className="absolute inset-0 size-full object-cover"
					/>
				) : (
					<div className="absolute inset-0 bg-gradient-to-br from-brand-dark via-brand to-accent" />
				)}
				<div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/40" />
				<BrandBar overlay />
				<div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-6xl items-end gap-4 px-4 pb-5 sm:gap-5 sm:pb-6">
					<RestaurantLogo restaurant={restaurant} size="large" />
					<div className="min-w-0 pb-1 text-white sm:pb-2">
						<h1 className="line-clamp-2 font-display text-2xl font-bold leading-tight drop-shadow-sm sm:text-4xl">
							{restaurant.name}
						</h1>
						<p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-white/80 sm:text-sm">
							<MapPin size={14} className="shrink-0" />
							<span className="truncate">
								{restaurant.address || restaurant.primaryBranch?.name}
							</span>
						</p>
					</div>
				</div>
			</section>
			<div className="sticky top-0 z-30 border-b border-ui-border bg-surface/95 backdrop-blur-xl">
				<div className="mx-auto max-w-6xl px-4">
					<StorefrontNav
						restaurantSlug={restaurant.slug}
						branchSlug={branchSlug}
						aboutActive={aboutActive}
						menuActive={menuActive}
						accountActive={accountActive}
					/>
				</div>
			</div>
			<AnimatedContent>{children}</AnimatedContent>
		</main>
	);
}

function MarketShell({
	restaurant,
	branchSlug,
	aboutActive,
	menuActive,
	accountActive,
	children,
}: {
	restaurant: PublicRestaurant;
	branchSlug: string;
	aboutActive: boolean;
	menuActive: boolean;
	accountActive: boolean;
	children: ReactNode;
}) {
	return (
		<main className="min-h-screen bg-canvas text-foreground lg:grid lg:grid-cols-[20rem_minmax(0,1fr)]">
			<aside className="relative hidden min-h-screen overflow-hidden bg-brand text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
				{restaurant.coverUrl && (
					<>
						<ResponsiveImage
							src={restaurant.coverUrl}
							sizes="20rem"
							alt=""
							className="absolute inset-x-0 top-0 h-64 w-full object-cover opacity-30"
						/>
						<div className="absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-black/20 to-brand" />
					</>
				)}
				<div className="relative flex h-full flex-col p-6">
					<div className="flex items-center justify-between">
						<Link
							to="/"
							className="inline-flex items-center gap-2 text-xs font-bold text-white/80 hover:text-white"
						>
							<UtensilsCrossed size={14} /> Jiko
						</Link>
						<ParaglideLocaleSwitcher />
					</div>
					<div className="mt-auto">
						<RestaurantLogo restaurant={restaurant} size="large" />
						<h1 className="mt-5 font-display text-3xl font-bold leading-tight">
							{restaurant.name}
						</h1>
						<p className="mt-3 flex items-start gap-2 text-sm leading-6 text-white/75">
							<MapPin size={15} className="mt-1 shrink-0" />
							{restaurant.address || restaurant.primaryBranch?.name}
						</p>
						<div className="mt-7">
							<StorefrontNav
								restaurantSlug={restaurant.slug}
								branchSlug={branchSlug}
								aboutActive={aboutActive}
								menuActive={menuActive}
								accountActive={accountActive}
								vertical
							/>
						</div>
					</div>
					<p className="mt-auto pt-8 text-xs text-white/55">
						{m.powered_by()} Jiko
					</p>
				</div>
			</aside>

			<div className="min-w-0">
				<div className="relative overflow-hidden bg-brand px-4 pb-5 pt-4 text-white lg:hidden">
					{restaurant.coverUrl && (
						<ResponsiveImage
							src={restaurant.coverUrl}
							sizes="100vw"
							alt=""
							className="absolute inset-0 size-full object-cover opacity-25"
						/>
					)}
					<div className="relative">
						<BrandBar />
						<div className="mt-8 flex items-end gap-3">
							<RestaurantLogo restaurant={restaurant} size="small" />
							<div className="min-w-0">
								<h1 className="truncate font-display text-2xl font-bold">
									{restaurant.name}
								</h1>
								<p className="mt-1 truncate text-xs text-white/75">
									{restaurant.address || restaurant.primaryBranch?.name}
								</p>
							</div>
						</div>
					</div>
				</div>
				<div className="sticky top-0 z-30 border-b border-ui-border bg-surface/95 px-4 backdrop-blur-xl lg:hidden">
					<StorefrontNav
						restaurantSlug={restaurant.slug}
						branchSlug={branchSlug}
						aboutActive={aboutActive}
						menuActive={menuActive}
						accountActive={accountActive}
					/>
				</div>
				<AnimatedContent>{children}</AnimatedContent>
			</div>
		</main>
	);
}

function BrandBar({ overlay = false }: { overlay?: boolean }) {
	return (
		<div
			className={
				overlay
					? 'absolute inset-x-0 top-0 mx-auto flex max-w-6xl items-center justify-between p-4'
					: 'flex items-center justify-between'
			}
		>
			<Link
				to="/"
				className={`inline-flex h-9 items-center gap-2 rounded-ui px-3 text-xs font-bold text-white backdrop-blur-md transition ${
					overlay
						? 'border border-white/20 bg-black/30 hover:bg-black/45'
						: 'bg-black/15 hover:bg-black/25'
				}`}
			>
				<UtensilsCrossed size={14} /> Jiko
			</Link>
			<ParaglideLocaleSwitcher />
		</div>
	);
}

function RestaurantLogo({
	restaurant,
	size,
}: {
	restaurant: PublicRestaurant;
	size: 'small' | 'large';
}) {
	const sizeClass =
		size === 'large' ? 'size-24 sm:size-28' : 'size-16 sm:size-20';
	return restaurant.logoUrl ? (
		<div
			className={`grid ${sizeClass} shrink-0 place-items-center overflow-hidden rounded-ui border border-white/30 bg-white p-2 shadow-xl`}
		>
			<ResponsiveImage
				src={restaurant.logoUrl}
				sizes={size === 'large' ? '112px' : '80px'}
				alt={`${restaurant.name} — ${m.restaurant_logo()}`}
				className="size-full object-contain"
			/>
		</div>
	) : (
		<div
			className={`grid ${sizeClass} shrink-0 place-items-center rounded-ui border border-white/30 bg-accent font-display text-3xl font-bold text-white shadow-xl`}
		>
			{restaurant.name.charAt(0)}
		</div>
	);
}

function StorefrontNav({
	restaurantSlug,
	branchSlug,
	aboutActive,
	menuActive,
	accountActive,
	vertical = false,
}: {
	restaurantSlug: string;
	branchSlug: string;
	aboutActive: boolean;
	menuActive: boolean;
	accountActive: boolean;
	vertical?: boolean;
}) {
	const base = vertical
		? 'flex min-h-11 items-center rounded-ui px-4 text-sm font-bold transition'
		: 'border-b-2 py-3 text-center text-sm font-bold transition';
	const active = vertical ? 'bg-white text-brand' : 'border-brand text-brand';
	const inactive = vertical
		? 'text-white/70 hover:bg-white/10 hover:text-white'
		: 'border-transparent text-muted hover:text-foreground';
	return (
		<nav
			className={vertical ? 'space-y-2' : 'grid grid-cols-3 gap-2'}
			aria-label={m.menu()}
		>
			<Link
				to="/r/$restaurantSlug"
				params={{ restaurantSlug }}
				search={{ branch: branchSlug }}
				aria-current={aboutActive && !menuActive ? 'page' : undefined}
				className={`${base} ${aboutActive && !menuActive ? active : inactive}`}
			>
				{m.about()}
			</Link>
			<Link
				to="/r/$restaurantSlug/menu"
				params={{ restaurantSlug }}
				search={{ branch: branchSlug }}
				aria-current={menuActive ? 'page' : undefined}
				className={`${base} ${menuActive ? active : inactive}`}
			>
				{m.menu()}
			</Link>
			<Link
				to="/r/$restaurantSlug/account"
				params={{ restaurantSlug }}
				search={{ branch: branchSlug }}
				aria-current={accountActive ? 'page' : undefined}
				className={`${base} ${accountActive ? active : inactive}`}
			>
				{m.account()}
			</Link>
		</nav>
	);
}

function AnimatedContent({ children }: { children: ReactNode }) {
	return (
		<motion.div
			initial={{ opacity: 0, y: 10 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.25 }}
		>
			{children}
		</motion.div>
	);
}
