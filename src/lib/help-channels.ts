import { normalizeCustomerPhone } from './business-rules.ts';

export const restaurantHelpChannelTypes = ['phone', 'whatsapp'] as const;
export type RestaurantHelpChannelType =
	(typeof restaurantHelpChannelTypes)[number];

export type RestaurantHelpChannel = {
	type: RestaurantHelpChannelType;
	value: string;
	message?: string | null;
};

export function normalizeHelpChannelValue(value: string) {
	return normalizeCustomerPhone(value);
}

export function helpChannelHref(channel: RestaurantHelpChannel) {
	const phone = normalizeHelpChannelValue(channel.value);
	if (channel.type === 'phone') return `tel:${phone}`;
	const number = phone.replace(/\D/g, '');
	const message = channel.message?.trim();
	return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}
