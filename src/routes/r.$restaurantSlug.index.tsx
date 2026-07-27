import { createFileRoute, getRouteApi } from '@tanstack/react-router';
import { StorefrontAbout } from '#/components/storefront/storefront-about';

export const Route = createFileRoute('/r/$restaurantSlug/')({
	component: RestaurantAbout,
});

const parentRoute = getRouteApi('/r/$restaurantSlug');

function RestaurantAbout() {
	const restaurant = parentRoute.useLoaderData();
	return <StorefrontAbout restaurant={restaurant} />;
}
