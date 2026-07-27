import {
	createFileRoute,
	notFound,
	Outlet,
	useMatchRoute,
} from '@tanstack/react-router';
import { StorefrontShell } from '#/components/storefront/storefront-shell';
import { getPublicRestaurant } from '#/data/restaurants.functions';

export const Route = createFileRoute('/r/$restaurantSlug')({
	validateSearch: (search: Record<string, unknown>) => ({
		branch: typeof search.branch === 'string' ? search.branch : undefined,
	}),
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
	const search = Route.useSearch();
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
	const accountActive = Boolean(
		matchRoute({
			to: '/r/$restaurantSlug/account',
			params: { restaurantSlug: restaurant.slug },
			fuzzy: true,
		}),
	);
	const branchSlug =
		restaurant.branches.find((branch) => branch.slug === search.branch)?.slug ??
		restaurant.primaryBranchSlug;
	return (
		<StorefrontShell
			restaurant={restaurant}
			branchSlug={branchSlug}
			aboutActive={aboutActive}
			menuActive={menuActive}
			accountActive={accountActive}
		>
			<Outlet />
		</StorefrontShell>
	);
}
