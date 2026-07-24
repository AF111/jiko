import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { MapPin, Plus, Search, UtensilsCrossed } from "lucide-react";
import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import { getPublicMenu } from "#/data/restaurants.functions";
import { selectionFeedback } from "#/lib/feedback";
import { configuredItemPrice, updateVariantSelection } from "#/lib/business-rules";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/r/$restaurantSlug/menu")({
	validateSearch: (search: Record<string, unknown>) => ({
		branch: typeof search.branch === "string" ? search.branch : undefined,
	}),
	loaderDeps: ({ search }) => ({ branch: search.branch }),
	loader: async ({ params, deps }) => {
		const menu = await getPublicMenu({
			data: { slug: params.restaurantSlug, branch: deps.branch },
		});
		if (!menu) throw notFound();
		return menu;
	},
	head: ({ loaderData }) => ({
		meta: [
			{ title: loaderData ? `Menu | ${loaderData.restaurant.name}` : "Menu" },
		],
	}),
	component: PublicMenuPage,
});

function PublicMenuPage() {
	const { restaurant, branches, branch, categories, items, categoryAssignments, variantGroups, variants } = Route.useLoaderData();
	const navigate = useNavigate({ from: Route.fullPath });
	const [categoryId, setCategoryId] = useState("all");
	const [search, setSearch] = useState("");
	const filtered = useMemo(() => {
		const query = search.trim().toLowerCase();
		return items.filter(
			(item) =>
				(categoryId === "all" || categoryAssignments.some((row) => row.itemId === item.id && row.categoryId === categoryId)) &&
				(!query ||
					item.name.toLowerCase().includes(query) ||
					item.description.toLowerCase().includes(query)),
		);
	}, [items, categoryAssignments, categoryId, search]);

	const formatPrice = (price: number) =>
		new Intl.NumberFormat(undefined, {
			style: "currency",
			currency: restaurant.currency,
		}).format(price / 100);

	return (
		<div className="mx-auto max-w-5xl px-4 py-5 pb-20">
			<motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-5 rounded-3xl border border-neutral-200/70 bg-white p-4 shadow-sm">
				<p className="mb-3 flex items-center gap-1.5 text-xs font-bold text-neutral-500"><MapPin size={13} className="text-brand" /> {branch.name}</p>
				<div className="flex flex-col gap-3 md:flex-row">
					{branches.length > 1 && (
						<label className="block text-xs font-bold text-neutral-500 md:w-64">
							{m.branch()}
							<select
								value={branch.slug}
								onChange={(event) =>
									navigate({
										search: (previous) => ({
											...previous,
											branch: event.target.value,
										}),
									})
								}
								className="mt-1.5 h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-700 outline-none focus:ring-2 focus:ring-brand/20"
							>
								{branches.map((option) => (
									<option key={option.id} value={option.slug}>
										{option.name}
									</option>
								))}
							</select>
						</label>
					)}
					<div className="relative flex-1">
						<Search
							size={16}
							className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
						/>
						<input
							value={search}
							onChange={(event) => setSearch(event.target.value)}
							placeholder={m.search_menu()}
							className="h-11 w-full rounded-xl bg-neutral-100 pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-brand/20"
						/>
					</div>
				</div>
				<div className="mt-3 flex gap-2 overflow-x-auto pb-1">
						<CategoryButton
							active={categoryId === "all"}
							onClick={() => setCategoryId("all")}
						>
							{m.all()}
						</CategoryButton>
						{categories.map((category) => (
							<CategoryButton
								key={category.id}
								active={categoryId === category.id}
								onClick={() => setCategoryId(category.id)}
							>
								{category.name}
							</CategoryButton>
						))}
				</div>
			</motion.div>
				{filtered.length ? (
					<div className="grid items-start gap-4 lg:grid-cols-2">
						{filtered.map((item) => (
							<PublicMenuItem
								key={item.id}
								item={item}
								groups={variantGroups.filter((group) => group.itemId === item.id)}
								variants={variants.filter((variant) => variant.itemId === item.id)}
								formatPrice={formatPrice}
							/>
						))}
					</div>
				) : (
					<div className="py-24 text-center text-neutral-400">
						<UtensilsCrossed size={38} className="mx-auto mb-3 opacity-30" />
						<p className="font-semibold text-neutral-500">{m.no_items_found()}</p>
						<p className="mt-1 text-sm">{m.try_another_search()}</p>
					</div>
				)}
				<p className="mt-10 text-center text-xs text-neutral-400">
					{m.powered_by()}{" "}
					<Link to="/" className="font-bold text-brand">
						Jiko
					</Link>
				</p>
		</div>
	);
}

type PublicMenu = NonNullable<Awaited<ReturnType<typeof getPublicMenu>>>;

function PublicMenuItem({
	item,
	groups,
	variants,
	formatPrice,
}: {
	item: PublicMenu["items"][number];
	groups: PublicMenu["variantGroups"];
	variants: PublicMenu["variants"];
	formatPrice: (price: number) => string;
}) {
	const [selected, setSelected] = useState<Record<string, string[]>>({});
	const [expanded, setExpanded] = useState(false);
	const chosen = variants.filter((variant) =>
		(selected[variant.groupId] ?? []).includes(variant.id),
	);
	const displayedPrice = configuredItemPrice(item.salePrice, chosen);
	const unavailable = !item.isAvailable || (item.trackInventory && item.isOutOfStock);

	const choose = (group: PublicMenu["variantGroups"][number], variantId: string) => {
		setSelected((current) => updateVariantSelection(current, group.id, variantId, group.displayType));
		selectionFeedback();
	};

	return (
		<article className={`group overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${unavailable ? "opacity-55" : ""}`}>
			<div className="flex min-h-40">
				<div className="flex min-w-0 flex-1 flex-col p-5">
					<h2 className="text-base font-bold leading-snug">{item.name}</h2>
					{item.description && <p className="mt-2 line-clamp-3 text-sm leading-5 text-neutral-500">{item.description}</p>}
					<div className="mt-auto flex items-center justify-between pt-4">
						<span className="font-bold text-[#17211b]">{formatPrice(displayedPrice)}</span>
						{unavailable ? <span className="text-xs font-bold text-neutral-500">{item.trackInventory && item.isOutOfStock ? m.out_of_stock() : m.unavailable()}</span> : groups.length > 0 ? <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-2 text-xs font-bold text-white shadow-md shadow-brand/20"><Plus size={14} className={expanded ? "rotate-45 transition" : "transition"} /> {m.options()}</button> : null}
					</div>
				</div>
				{item.imageUrl ? (
					<img src={item.imageUrl} alt={item.name} className="m-3 ml-0 size-28 shrink-0 rounded-xl object-cover sm:size-36" />
				) : (
					<div className="m-3 ml-0 grid size-28 shrink-0 place-items-center rounded-xl bg-[#f2eee5] text-brand sm:size-36"><UtensilsCrossed size={26} /></div>
				)}
			</div>
			{!unavailable && groups.length > 0 && expanded && (
				<motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="space-y-5 border-t bg-neutral-50/70 p-4">
					{groups.map((group, groupIndex) => {
						const options = variants.filter((variant) => variant.groupId === group.id);
						if (!options.length) return null;
						return <div key={group.id}>
							<div className="mb-2 flex items-end justify-between gap-3"><p className="text-sm font-bold text-neutral-700">{group.name || `${m.options()} ${groupIndex + 1}`}</p><span className="text-[10px] font-semibold uppercase tracking-wide text-neutral-400">{group.displayType === "checkboxes" ? m.choose_any() : m.choose_one()}</span></div>
							{group.displayType === "select" ? (
								<select value={selected[group.id]?.[0] ?? ""} onChange={(event) => event.target.value && choose(group, event.target.value)} className="h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm">
									<option value="">{m.choose()}</option>
									{options.map((option) => <option key={option.id} value={option.id}>{option.name}{option.isAddonPrice && option.salePrice ? ` (+${formatPrice(option.salePrice)})` : ""}</option>)}
								</select>
							) : group.displayType === "radio" ? (
								<div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
									{options.map((option) => {
										const active = selected[group.id]?.[0] === option.id;
										return <label key={option.id} className={`flex cursor-pointer items-center border-b px-3 py-3 text-sm last:border-b-0 ${active ? "bg-brand/5 text-brand-dark" : ""}`}>
											<input type="radio" name={`variant-${group.id}`} value={option.id} checked={active} onChange={() => choose(group, option.id)} className="mr-3 size-4 accent-orange-500" />
											<span className="flex-1 font-semibold">{option.name}</span>
											{option.isAddonPrice && option.salePrice ? <span className="ml-2 text-xs text-neutral-500">+{formatPrice(option.salePrice)}</span> : null}
										</label>;
									})}
								</div>
							) : (
								<div className="grid gap-2 sm:grid-cols-2">
									{options.map((option) => {
										const active = selected[group.id]?.includes(option.id) ?? false;
										return <button type="button" key={option.id} onClick={() => choose(group, option.id)} className={`flex items-center rounded-xl border bg-white px-3 py-3 text-left text-xs font-bold ${active ? "border-brand ring-2 ring-brand/10 text-brand-dark" : "border-neutral-200"}`}>
											<span className={`mr-2 grid size-4 place-items-center border ${group.displayType === "checkboxes" ? "rounded-sm" : "rounded-full"} ${active ? "border-brand bg-brand text-white" : "border-neutral-300"}`}>{active ? "✓" : ""}</span><span className="flex-1">{option.name}</span>{option.isAddonPrice && option.salePrice ? <span className="ml-2 text-neutral-500">+{formatPrice(option.salePrice)}</span> : null}
										</button>;
									})}
								</div>
							)}
						</div>;
					})}
				</motion.div>
			)}
		</article>
	);
}

function CategoryButton({
	active,
	onClick,
	children,
}: {
	active: boolean;
	onClick: () => void;
	children: React.ReactNode;
}) {
	return (
		<button
			onClick={onClick}
			className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${active ? "bg-brand text-white shadow-md shadow-brand/20" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}
		>
			{children}
		</button>
	);
}
