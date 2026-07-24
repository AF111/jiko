import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import { Building2, ExternalLink, Globe, Mail, MapPin, Phone } from "lucide-react";
import { motion } from "framer-motion";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/r/$restaurantSlug/")({
	component: RestaurantAbout,
});

const parentRoute = getRouteApi("/r/$restaurantSlug");

function RestaurantAbout() {
	const restaurant = parentRoute.useLoaderData();
	return (
		<div className="mx-auto max-w-5xl px-4 py-6 pb-20">
			<motion.section initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="rounded-3xl border border-neutral-200/70 bg-white p-5 shadow-sm sm:p-7">
				<p className="text-xs font-bold uppercase tracking-[.18em] text-brand">{m.about_us()}</p>
				<h2 className="mt-2 font-display text-2xl font-bold">{restaurant.name}</h2>
				<p className="mt-4 whitespace-pre-wrap text-[15px] leading-7 text-neutral-600">{restaurant.description || m.welcome_restaurant()}</p>
			</motion.section>

			<div className="mt-4 grid gap-4 md:grid-cols-2">
				<motion.section initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="rounded-3xl border border-neutral-200/70 bg-white p-5 shadow-sm sm:p-6">
					<h2 className="font-display text-lg font-bold">{m.contact()}</h2>
					<div className="mt-4 space-y-1">
						{restaurant.address && <Contact icon={<MapPin size={18} />} label={m.address()} value={restaurant.address} />}
						{restaurant.phone && <Contact icon={<Phone size={18} />} label={m.phone()} value={restaurant.phone} href={`tel:${restaurant.phone}`} />}
						{restaurant.email && <Contact icon={<Mail size={18} />} label={m.email()} value={restaurant.email} href={`mailto:${restaurant.email}`} />}
						{restaurant.website && <Contact icon={<Globe size={18} />} label={m.website()} value={m.visit_website()} href={restaurant.website} external />}
					</div>
				</motion.section>

				<motion.section initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="rounded-3xl border border-neutral-200/70 bg-white p-5 shadow-sm sm:p-6">
					<div className="flex items-center gap-2"><Building2 size={18} className="text-brand" /><h2 className="font-display text-lg font-bold">{m.locations()}</h2></div>
					<div className="mt-4 space-y-2">
						{restaurant.branches.map((branch) => (
							<Link key={branch.id} to="/r/$restaurantSlug/menu" params={{ restaurantSlug: restaurant.slug }} search={{ branch: branch.slug }} className="flex items-start gap-3 rounded-2xl bg-neutral-50 p-4 transition active:scale-[.99]">
								<MapPin size={17} className="mt-0.5 shrink-0 text-brand" />
								<span><span className="block text-sm font-bold">{branch.name}</span><span className="mt-1 block text-xs leading-5 text-neutral-500">{branch.address || m.open_menu()}</span></span>
							</Link>
						))}
					</div>
				</motion.section>
			</div>
			<p className="mt-8 text-center text-xs text-neutral-400">{m.powered_by()} <Link to="/" className="font-bold text-brand">Jiko</Link></p>
		</div>
	);
}

function Contact({ icon, label, value, href, external }: { icon: React.ReactNode; label: string; value: string; href?: string; external?: boolean }) {
	const content = <><span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">{icon}</span><span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-neutral-400">{label}</span><span className="mt-0.5 flex items-center gap-1 truncate text-sm font-semibold">{value}{external && <ExternalLink size={12} />}</span></span></>;
	return href ? <a href={href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined} className="flex items-center gap-3 rounded-xl p-2 active:bg-neutral-50">{content}</a> : <div className="flex items-center gap-3 rounded-xl p-2">{content}</div>;
}
