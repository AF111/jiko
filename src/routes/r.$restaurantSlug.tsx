import {
	createFileRoute,
	Link,
	notFound,
	Outlet,
	useMatchRoute,
} from '@tanstack/react-router';
import { motion, useScroll, useTransform } from 'framer-motion';
import { UtensilsCrossed } from 'lucide-react';
import ParaglideLocaleSwitcher from '#/components/LocaleSwitcher';
import { getPublicRestaurant } from '#/data/restaurants.functions';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/r/$restaurantSlug')({
	loader: async ({ params }) => {
		const restaurant = await getPublicRestaurant({
			data: { slug: params.restaurantSlug },
		});
		if (!restaurant) throw notFound();
		return restaurant;
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData ? `${loaderData.name} | Jiko` : 'Restaurant | Jiko',
			},
			{ name: 'description', content: loaderData?.description ?? '' },
		],
	}),
	component: PublicRestaurantShell,
});

function PublicRestaurantShell() {
	const restaurant = Route.useLoaderData();
	const matchRoute = useMatchRoute();
	const aboutActive = Boolean(
		matchRoute({
			to: '/r/$restaurantSlug',
			params: { restaurantSlug: restaurant.slug },
		}),
	);
	const menuActive = Boolean(
		matchRoute({
			to: '/r/$restaurantSlug/menu',
			params: { restaurantSlug: restaurant.slug },
			fuzzy: true,
		}),
	);
	const { scrollY } = useScroll();
	const heroScale = useTransform(scrollY, [0, 280], [1, 1.06]);
	const heroOpacity = useTransform(scrollY, [0, 260], [1, 0.45]);
	return (
		<main className="min-h-screen bg-[#f7f7f5] text-[#17211b]">
			<motion.section
				style={{ opacity: heroOpacity }}
				className="relative h-52 overflow-hidden bg-[#26352b] sm:h-64"
			>
				{restaurant.coverUrl ? (
					<motion.img
						style={{ scale: heroScale }}
						src={restaurant.coverUrl}
						alt=""
						className="absolute inset-0 size-full object-cover blur-xs"
					/>
				) : (
					<div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,rgba(244,125,65,.5),transparent_38%),linear-gradient(135deg,#17211b,#33493b)]" />
				)}
				<div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/25" />
				<Link
					to="/"
					className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/25 px-3 py-2 text-xs font-bold text-white backdrop-blur"
				>
					<UtensilsCrossed size={13} /> Jiko
				</Link>
				<div className="absolute right-4 top-4">
					<ParaglideLocaleSwitcher />
				</div>
				<div className="absolute inset-x-0 bottom-5 mx-auto flex max-w-5xl items-end gap-4 px-4">
					{restaurant.logoUrl ? (
						<div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-3xl shadow-[0_16px_40px_rgba(0,0,0,.3)] sm:size-32">
							<img
								src={restaurant.logoUrl}
								alt={`${restaurant.name} logo`}
								className="size-full object-contain"
							/>
						</div>
					) : (
						<div className="grid size-28 shrink-0 place-items-center rounded-3xl border border-white/30 bg-brand font-display text-4xl font-bold text-white shadow-[0_16px_40px_rgba(0,0,0,.3)] sm:size-32">
							{restaurant.name.charAt(0)}
						</div>
					)}
					<div className="min-w-0 pb-1 text-white">
						<h1 className="line-clamp-2 font-display text-2xl font-bold leading-tight drop-shadow sm:text-3xl">
							{restaurant.name}
						</h1>
						{restaurant.description && (
							<p className="mt-1.5 line-clamp-2 max-w-2xl text-sm text-white/85">
								{restaurant.description}
							</p>
						)}
					</div>
				</div>
			</motion.section>

			<div className="sticky top-0 z-30 border-b border-neutral-200/70 bg-white/95 shadow-sm backdrop-blur-xl">
				<div className="mx-auto max-w-5xl px-3">
					<nav className="grid grid-cols-2" aria-label={m.menu()}>
						<Link
							to="/r/$restaurantSlug"
							params={{ restaurantSlug: restaurant.slug }}
							className={`border-b-2 py-2 text-center text-sm font-bold transition ${aboutActive && !menuActive ? 'border-brand text-brand' : 'border-transparent text-neutral-400'}`}
						>
							{m.about()}
						</Link>
						<Link
							to="/r/$restaurantSlug/menu"
							params={{ restaurantSlug: restaurant.slug }}
							search={{ branch: restaurant.primaryBranchSlug }}
							className={`border-b-2 py-2 text-center text-sm font-bold transition ${menuActive ? 'border-brand text-brand' : 'border-transparent text-neutral-400'}`}
						>
							{m.menu()}
						</Link>
					</nav>
				</div>
			</div>
			<motion.div
				initial={{ opacity: 0, y: 10 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: 0.25 }}
			>
				<Outlet />
			</motion.div>
		</main>
	);
}
