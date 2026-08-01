import {
	createFileRoute,
	getRouteApi,
	Link,
	notFound,
	useNavigate,
} from '@tanstack/react-router';
import { motion } from 'framer-motion';
import {
	CalendarClock,
	Check,
	Clock3,
	MapPin,
	Minus,
	Plus,
	Search,
	ShoppingBag,
	UtensilsCrossed,
	X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BlurHashPlaceholder } from '#/components/blurhash-placeholder';
import { CustomerCheckout } from '#/components/storefront/customer-checkout';
import { ResponsiveImage } from '#/components/responsive-image';
import { getPublicMenu } from '#/data/restaurants.functions';
import {
	configuredItemPrice,
	updateVariantSelection,
} from '#/lib/business-rules';
import { selectionFeedback } from '#/lib/feedback';
import { imageVariantUrl } from '#/lib/image-variants';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/r/$restaurantSlug/menu')({
	validateSearch: (search: Record<string, unknown>) => ({
		branch: typeof search.branch === 'string' ? search.branch : undefined,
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
			{
				title: loaderData
					? `${m.menu()} | ${loaderData.restaurant.name}`
					: m.menu(),
			},
		],
	}),
	pendingMs: 0,
	pendingMinMs: 300,
	pendingComponent: PublicMenuPending,
	component: PublicMenuPage,
});

const parentRoute = getRouteApi('/r/$restaurantSlug');

type PublicMenu = NonNullable<Awaited<ReturnType<typeof getPublicMenu>>>;
type MenuItem = PublicMenu['items'][number];
type MenuVariant = PublicMenu['variants'][number];
type CartLine = {
	key: string;
	item: MenuItem;
	variants: MenuVariant[];
	quantity: number;
	unitPrice: number;
};

function PublicMenuPending() {
	const restaurant = parentRoute.useLoaderData();
	const market = restaurant.storefrontStyle === 'market';
	return (
		<div
			className={`mx-auto px-4 py-5 pb-32 ${
				market ? 'max-w-7xl sm:px-6 lg:px-10 lg:py-10' : 'max-w-6xl'
			}`}
			aria-busy="true"
		>
			<span className="sr-only">{m.please_wait()}</span>
			<MenuToolbarSkeleton market={market} />
			{market ? (
				<div className="mt-8 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8">
					<aside className="hidden animate-pulse lg:block">
						<div className="h-3 w-20 rounded bg-ui-border/50" />
						<div className="mt-4 h-9 rounded-ui bg-ui-border/55" />
						<div className="mt-2 h-9 rounded-ui bg-ui-border/45" />
						<div className="mt-2 h-9 rounded-ui bg-ui-border/45" />
					</aside>
					<MenuItemsSkeleton market />
				</div>
			) : (
				<MenuItemsSkeleton market={false} />
			)}
		</div>
	);
}

function PublicMenuPage() {
	const data = Route.useLoaderData();
	const restaurant = parentRoute.useLoaderData();
	const market = restaurant.storefrontStyle === 'market';
	const navigate = useNavigate({ from: Route.fullPath });
	const [categoryId, setCategoryId] = useState('all');
	const [search, setSearch] = useState('');
	const [customizing, setCustomizing] = useState<MenuItem | null>(null);
	const [cart, setCart] = useState<CartLine[]>([]);
	const [cartOpen, setCartOpen] = useState(false);
	const filtered = useMemo(() => {
		const query = search.trim().toLowerCase();
		return data.items.filter(
			(item) =>
				(categoryId === 'all' ||
					data.categoryAssignments.some(
						(row) => row.itemId === item.id && row.categoryId === categoryId,
					)) &&
				(!query ||
					item.name.toLowerCase().includes(query) ||
					item.description.toLowerCase().includes(query)),
		);
	}, [categoryId, data, search]);
	const selectedCategory = data.categories.find(
		(category) => category.id === categoryId,
	);
	const formatPrice = (price: number) =>
		new Intl.NumberFormat(undefined, {
			style: 'currency',
			currency: data.restaurant.currency,
		}).format(price / 100);
	const addLine = (
		item: MenuItem,
		selectedVariants: MenuVariant[],
		quantity: number,
	) => {
		const variantIds = selectedVariants.map((variant) => variant.id).sort();
		const key = `${item.id}:${variantIds.join(',')}`;
		const unitPrice = configuredItemPrice(item.salePrice, selectedVariants);
		setCart((current) => {
			const existing = current.find((line) => line.key === key);
			return existing
				? current.map((line) =>
						line.key === key
							? { ...line, quantity: Math.min(20, line.quantity + quantity) }
							: line,
					)
				: [
						...current,
						{ key, item, variants: selectedVariants, quantity, unitPrice },
					];
		});
		setCustomizing(null);
		selectionFeedback();
	};
	const cartCount = cart.reduce((total, line) => total + line.quantity, 0);
	const cartTotal = cart.reduce(
		(total, line) => total + line.unitPrice * line.quantity,
		0,
	);
	return (
		<div
			className={`mx-auto px-4 py-5 pb-32 ${
				market ? 'max-w-7xl sm:px-6 lg:px-10 lg:py-10' : 'max-w-6xl'
			}`}
		>
			<MenuToolbar
				data={data}
				market={market}
				search={search}
				categoryId={categoryId}
				onSearchChange={setSearch}
				onCategoryChange={setCategoryId}
				onBranchChange={(branch) =>
					void navigate({
						search: (previous) => ({ ...previous, branch }),
					})
				}
			/>

			<div
				className={
					market
						? 'mt-8 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8'
						: ''
				}
			>
				{market && (
					<aside className="hidden lg:block">
						<div className="sticky top-6">
							<p className="mb-3 text-xs font-bold uppercase tracking-widest text-muted">
								{m.categories()}
							</p>
							<CategoryNavigation
								categories={data.categories}
								activeId={categoryId}
								onChange={setCategoryId}
								vertical
							/>
						</div>
					</aside>
				)}
				<div>
					{selectedCategory?.description && (
						<p className="mb-4 max-w-3xl text-sm leading-6 text-muted">
							{selectedCategory.description}
						</p>
					)}
					<MenuItemsGrid
						items={filtered}
						data={data}
						market={market}
						formatPrice={formatPrice}
						onCustomize={setCustomizing}
						onAdd={addLine}
					/>
				</div>
			</div>

			<p className="mt-10 text-center text-xs text-muted">
				{m.powered_by()}{' '}
				<Link to="/" className="font-bold text-brand">
					Jiko
				</Link>
			</p>

			{cartCount > 0 && (
				<button
					type="button"
					onClick={() => setCartOpen(true)}
					className="fixed inset-x-4 bottom-4 z-30 mx-auto flex h-14 max-w-xl items-center justify-between rounded-ui bg-brand px-4 text-white shadow-2xl transition active:scale-[.99]"
				>
					<span className="flex items-center gap-3 text-sm font-black">
						<span className="grid size-8 place-items-center rounded-lg bg-white/15">
							{cartCount}
						</span>
						<ShoppingBag size={18} /> {m.view_order()}
					</span>
					<span className="font-mono font-black">{formatPrice(cartTotal)}</span>
				</button>
			)}

			{customizing && (
				<MenuItemDialog
					item={customizing}
					groups={data.variantGroups.filter(
						(group) => group.itemId === customizing.id,
					)}
					variants={data.variants.filter(
						(variant) => variant.itemId === customizing.id,
					)}
					formatPrice={formatPrice}
					onClose={() => setCustomizing(null)}
					onAdd={(selected, quantity) =>
						addLine(customizing, selected, quantity)
					}
				/>
			)}
			{cartOpen && (
				<CustomerCheckout
					data={data}
					cart={cart}
					formatPrice={formatPrice}
					onClose={() => setCartOpen(false)}
					onChangeQuantity={(key, quantity) =>
						setCart((current) =>
							quantity > 0
								? current.map((line) =>
										line.key === key
											? { ...line, quantity: Math.min(20, quantity) }
											: line,
									)
								: current.filter((line) => line.key !== key),
						)
					}
					onPlaced={() => setCart([])}
				/>
			)}
		</div>
	);
}

function MenuToolbar({
	data,
	market,
	search,
	categoryId,
	onSearchChange,
	onCategoryChange,
	onBranchChange,
}: {
	data: PublicMenu;
	market: boolean;
	search: string;
	categoryId: string;
	onSearchChange: (value: string) => void;
	onCategoryChange: (value: string) => void;
	onBranchChange: (value: string) => void;
}) {
	return (
		<section
			className={
				market
					? 'border-b border-ui-border pb-7'
					: 'overflow-hidden rounded-ui border border-ui-border bg-surface shadow-sm'
			}
		>
			<div
				className={`grid gap-4 ${
					market
						? 'lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-end'
						: 'p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-end'
				}`}
			>
				<div>
					<span
						className={`inline-flex items-center gap-1.5 rounded-ui px-2.5 py-1 text-xs font-bold ${
							data.branch.openState.isOpen
								? 'bg-success-tint text-success'
								: 'bg-surface-muted text-muted'
						}`}
					>
						<Clock3 size={13} />
						{data.branch.openState.isOpen ? m.open_now() : m.closed_now()}
					</span>
					{data.branches.length > 1 && (
						<h2
							className={
								market
									? 'mt-4 font-display text-3xl font-bold sm:text-4xl'
									: 'mt-3 text-xl font-bold'
							}
						>
							{data.branch.name}
						</h2>
					)}
					<p
						className={`${data.branches.length > 1 ? 'mt-1' : 'mt-3'} flex items-start gap-2 text-sm text-muted`}
					>
						<MapPin size={15} className="mt-0.5 shrink-0 text-brand" />
						{data.branch.address || data.restaurant.name}
					</p>
				</div>
				{data.branches.length > 1 && (
					<label className="block text-xs font-bold text-muted">
						{m.location()}
						<select
							value={data.branch.slug}
							onChange={(event) => onBranchChange(event.target.value)}
							className="ui-control mt-2 font-bold"
						>
							{data.branches.map((branch) => (
								<option key={branch.id} value={branch.slug}>
									{branch.name}
								</option>
							))}
						</select>
					</label>
				)}
			</div>
			<div
				className={
					market
						? 'mt-6'
						: 'border-t border-ui-border bg-surface-muted p-3 sm:p-4'
				}
			>
				<label className="relative block">
					<span className="sr-only">{m.search()}</span>
					<Search
						size={17}
						className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
					/>
					<input
						type="search"
						value={search}
						onChange={(event) => onSearchChange(event.target.value)}
						placeholder={m.search_menu()}
						className="ui-control pl-10"
					/>
				</label>
				<div className={market ? 'mt-3 lg:hidden' : 'mt-3'}>
					<CategoryNavigation
						categories={data.categories}
						activeId={categoryId}
						onChange={onCategoryChange}
					/>
				</div>
			</div>
		</section>
	);
}

function MenuToolbarSkeleton({ market }: { market: boolean }) {
	return (
		<section
			className={
				market
					? 'border-b border-ui-border pb-7'
					: 'overflow-hidden rounded-ui border border-ui-border bg-surface shadow-sm'
			}
			aria-hidden="true"
		>
			<div
				className={`grid gap-4 ${
					market
						? 'lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-end'
						: 'p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-end'
				}`}
			>
				<div className="animate-pulse">
					<div className="h-6 w-24 rounded-ui bg-ui-border/60" />
					<div className="mt-4 h-5 w-48 rounded bg-ui-border/70" />
					<div className="mt-2 h-4 w-64 max-w-full rounded bg-ui-border/50" />
				</div>
			</div>
			<div
				className={
					market
						? 'mt-6'
						: 'border-t border-ui-border bg-surface-muted p-3 sm:p-4'
				}
			>
				<div className="h-11 animate-pulse rounded-ui bg-ui-border/55" />
				<div className="mt-3 flex gap-2 overflow-hidden">
					{['all', 'one', 'two', 'three'].map((id, index) => (
						<div
							key={id}
							className={`h-9 shrink-0 animate-pulse rounded-ui bg-ui-border/50 ${
								index === 0 ? 'w-16' : 'w-24'
							}`}
						/>
					))}
				</div>
			</div>
		</section>
	);
}

function CategoryNavigation({
	categories,
	activeId,
	onChange,
	vertical = false,
}: {
	categories: PublicMenu['categories'];
	activeId: string;
	onChange: (value: string) => void;
	vertical?: boolean;
}) {
	return (
		<div className={vertical ? 'space-y-1' : 'flex gap-2 overflow-x-auto pb-1'}>
			<CategoryButton
				active={activeId === 'all'}
				onClick={() => onChange('all')}
				vertical={vertical}
			>
				{m.all()}
			</CategoryButton>
			{categories.map((category) => (
				<CategoryButton
					key={category.id}
					active={activeId === category.id}
					onClick={() => onChange(category.id)}
					vertical={vertical}
				>
					{category.name}
				</CategoryButton>
			))}
		</div>
	);
}

function MenuItemsGrid({
	items,
	data,
	market,
	formatPrice,
	onCustomize,
	onAdd,
}: {
	items: MenuItem[];
	data: PublicMenu;
	market: boolean;
	formatPrice: (price: number) => string;
	onCustomize: (item: MenuItem) => void;
	onAdd: (
		item: MenuItem,
		selectedVariants: MenuVariant[],
		quantity: number,
	) => void;
}) {
	if (!items.length)
		return (
			<div className="py-24 text-center text-muted">
				<UtensilsCrossed size={36} className="mx-auto opacity-30" />
				<p className="mt-3 font-bold">{m.no_items_found()}</p>
				<p className="mt-1 text-sm">{m.try_another_search()}</p>
			</div>
		);
	return (
		<div
			className={`grid items-start gap-3 ${
				market ? 'sm:grid-cols-2 xl:grid-cols-3' : 'mt-5 lg:grid-cols-2'
			}`}
		>
			{items.map((item, index) => (
				<MenuItemCard
					key={item.id}
					item={item}
					index={index}
					data={data}
					market={market}
					formatPrice={formatPrice}
					onCustomize={onCustomize}
					onAdd={onAdd}
				/>
			))}
		</div>
	);
}

function MenuItemCard({
	item,
	index,
	data,
	market,
	formatPrice,
	onCustomize,
	onAdd,
}: {
	item: MenuItem;
	index: number;
	data: PublicMenu;
	market: boolean;
	formatPrice: (price: number) => string;
	onCustomize: (item: MenuItem) => void;
	onAdd: (
		item: MenuItem,
		selectedVariants: MenuVariant[],
		quantity: number,
	) => void;
}) {
	const [imageSettled, setImageSettled] = useState(!item.imageUrl);
	const groups = data.variantGroups.filter((group) => group.itemId === item.id);
	return (
		<div className="relative min-h-full">
			<motion.article
				initial={{ opacity: 0, y: 8 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ delay: Math.min(index * 0.025, 0.2) }}
				className={`group h-full overflow-hidden rounded-ui border border-ui-border bg-surface shadow-sm transition hover:border-ui-border-strong hover:shadow-md ${
					market
						? 'flex min-h-full flex-col'
						: 'grid min-h-36 grid-cols-[minmax(0,1fr)_7.5rem] sm:grid-cols-[minmax(0,1fr)_9rem]'
				} ${imageSettled ? '' : 'invisible'}`}
			>
				<div className="flex min-w-0 flex-1 flex-col p-4">
					<h3
						className={
							market
								? 'font-display text-lg font-bold leading-snug'
								: 'font-bold leading-snug'
						}
					>
						{item.name}
					</h3>
					{item.description && (
						<p className="mt-1.5 line-clamp-2 text-sm leading-5 text-muted">
							{item.description}
						</p>
					)}
					<div className="mt-auto flex items-end justify-between gap-3 pt-4">
						<span className="font-mono text-sm font-bold">
							{formatPrice(item.salePrice)}
						</span>
						<ItemOrderAction
							item={item}
							hasOptions={groups.length > 0}
							orderingOpen={data.branch.openState.isOpen}
							prebookingAvailable={Boolean(data.ordering.nextOpeningAt)}
							onAdd={() =>
								groups.length ? onCustomize(item) : onAdd(item, [], 1)
							}
						/>
					</div>
				</div>
				{item.imageUrl ? (
					<MenuItemImage
						item={item}
						market={market}
						onSettled={() => setImageSettled(true)}
					/>
				) : (
					<div
						className={`grid place-items-center bg-surface-muted text-brand ${
							market ? 'order-first h-44 w-full' : 'min-h-36'
						}`}
					>
						<UtensilsCrossed size={25} />
					</div>
				)}
			</motion.article>
			{!imageSettled && (
				<MenuItemSkeletonCard
					market={market}
					blurHash={item.imageBlurHash}
					className="absolute inset-0"
				/>
			)}
		</div>
	);
}

function MenuItemImage({
	item,
	market,
	onSettled,
}: {
	item: MenuItem;
	market: boolean;
	onSettled: () => void;
}) {
	const [loaded, setLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	const frameRef = useRef<HTMLDivElement>(null);
	const backdropUrl = item.imageUrl
		? (imageVariantUrl(item.imageUrl, 160) ?? item.imageUrl)
		: '';
	const frameClass = market
		? 'order-first h-44 w-full'
		: 'min-h-36 sm:min-h-36';
	useEffect(() => {
		const image = frameRef.current?.querySelector<HTMLImageElement>(
			'[data-menu-item-foreground]',
		);
		if (!image?.complete) return;
		if (image.naturalWidth > 0) {
			setLoaded(true);
			onSettled();
		} else {
			setFailed(true);
			onSettled();
		}
	}, [onSettled]);
	return (
		<div
			ref={frameRef}
			className={`relative overflow-hidden bg-surface-muted ${frameClass}`}
			aria-busy={!loaded && !failed}
		>
			<BlurHashPlaceholder
				hash={item.imageBlurHash}
				className="absolute inset-0 size-full scale-110 bg-surface-muted object-cover"
			/>
			{backdropUrl && (
				<img
					src={backdropUrl}
					alt=""
					aria-hidden="true"
					loading="lazy"
					decoding="async"
					className={`absolute inset-0 size-full scale-110 object-cover blur-xl transition-opacity duration-300 ${
						loaded ? 'opacity-65' : 'opacity-0'
					}`}
				/>
			)}
			{failed ? (
				<div className="absolute inset-0 z-10 grid place-items-center bg-surface-muted text-brand">
					<UtensilsCrossed size={25} />
				</div>
			) : (
				<ResponsiveImage
					data-menu-item-foreground=""
					src={item.imageUrl ?? ''}
					imageSlot="item-menu"
					sizes={
						market
							? '(min-width: 1280px) 22vw, (min-width: 640px) 45vw, 100vw'
							: '(min-width: 1024px) 18rem, 40vw'
					}
					alt={item.name}
					loading="lazy"
					decoding="async"
					onLoad={() => {
						setLoaded(true);
						onSettled();
					}}
					onError={() => {
						setFailed(true);
						onSettled();
					}}
					className="absolute inset-0 z-10 size-full object-contain"
				/>
			)}
		</div>
	);
}

function MenuItemSkeletonCard({
	market,
	blurHash,
	className = '',
}: {
	market: boolean;
	blurHash?: string | null;
	className?: string;
}) {
	return (
		<div
			className={`overflow-hidden rounded-ui border border-ui-border bg-surface shadow-sm ${
				market
					? 'flex min-h-full flex-col'
					: 'grid min-h-36 grid-cols-[minmax(0,1fr)_7.5rem] sm:grid-cols-[minmax(0,1fr)_9rem]'
			} ${className}`}
			aria-hidden="true"
		>
			<div className="flex min-w-0 flex-1 animate-pulse flex-col p-4">
				<div className="h-5 w-2/3 rounded bg-ui-border/70" />
				<div className="mt-3 h-3 w-full rounded bg-ui-border/50" />
				<div className="mt-2 h-3 w-4/5 rounded bg-ui-border/50" />
				<div className="mt-auto flex items-end justify-between gap-3 pt-5">
					<div className="h-4 w-20 rounded bg-ui-border/70" />
					<div className="h-9 w-20 rounded-ui bg-ui-border/60" />
				</div>
			</div>
			<div
				className={`relative overflow-hidden bg-surface-muted ${
					market ? 'order-first h-44 w-full' : 'min-h-36'
				}`}
			>
				{blurHash ? (
					<BlurHashPlaceholder
						hash={blurHash}
						className="absolute inset-0 size-full scale-110 object-cover"
					/>
				) : (
					<div className="absolute inset-0 animate-pulse bg-ui-border/50" />
				)}
			</div>
		</div>
	);
}

function MenuItemsSkeleton({ market }: { market: boolean }) {
	return (
		<div
			className={`grid items-start gap-3 ${
				market ? 'sm:grid-cols-2 xl:grid-cols-3' : 'mt-5 lg:grid-cols-2'
			}`}
			aria-hidden="true"
		>
			{[
				'menu-skeleton-1',
				'menu-skeleton-2',
				'menu-skeleton-3',
				'menu-skeleton-4',
				'menu-skeleton-5',
				'menu-skeleton-6',
			].map((skeletonId) => (
				<MenuItemSkeletonCard key={skeletonId} market={market} />
			))}
		</div>
	);
}

function ItemOrderAction({
	item,
	hasOptions,
	orderingOpen,
	prebookingAvailable,
	onAdd,
}: {
	item: MenuItem;
	hasOptions: boolean;
	orderingOpen: boolean;
	prebookingAvailable: boolean;
	onAdd: () => void;
}) {
	const unavailable = !item.isAvailable || item.isOutOfStock;
	if (unavailable)
		return (
			<span className="text-xs font-bold text-muted">
				{item.isOutOfStock ? m.out_of_stock() : m.unavailable()}
			</span>
		);
	if (!item.onlineOrderingEnabled)
		return (
			<span className="text-xs font-semibold text-muted">
				{m.in_store_only()}
			</span>
		);
	if (!orderingOpen && !prebookingAvailable)
		return (
			<span className="text-xs font-semibold text-muted">{m.closed_now()}</span>
		);
	return (
		<button
			type="button"
			onClick={onAdd}
			className={`inline-flex h-9 items-center gap-1.5 rounded-ui px-3 text-xs font-black ${
				orderingOpen
					? 'bg-brand text-white'
					: 'border border-brand/30 bg-info-tint text-brand'
			}`}
		>
			{orderingOpen ? <Plus size={14} /> : <CalendarClock size={14} />}
			{orderingOpen
				? hasOptions
					? m.choose_options()
					: m.add()
				: m.prebook_order()}
		</button>
	);
}

function MenuItemDialog({
	item,
	groups,
	variants,
	formatPrice,
	onClose,
	onAdd,
}: {
	item: MenuItem;
	groups: PublicMenu['variantGroups'];
	variants: PublicMenu['variants'];
	formatPrice: (price: number) => string;
	onClose: () => void;
	onAdd: (variants: MenuVariant[], quantity: number) => void;
}) {
	const [selected, setSelected] = useState<Record<string, string[]>>({});
	const [quantity, setQuantity] = useState(1);
	const chosen = variants.filter((variant) =>
		(selected[variant.groupId] ?? []).includes(variant.id),
	);
	const unitPrice = configuredItemPrice(item.salePrice, chosen);
	return (
		<div className="fixed inset-0 z-50 grid place-items-end bg-black/55 sm:place-items-center sm:p-4">
			<div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-xl bg-surface text-foreground shadow-2xl sm:rounded-xl">
				<div className="flex items-start justify-between gap-4 border-b border-ui-border p-5">
					<div>
						<h2 className="text-lg font-black">{item.name}</h2>
						{item.description && (
							<p className="mt-1 text-sm text-muted">{item.description}</p>
						)}
					</div>
					<button
						type="button"
						onClick={onClose}
						className="grid size-9 shrink-0 place-items-center rounded-ui bg-surface-muted"
					>
						<X size={16} />
					</button>
				</div>
				<div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
					{groups.map((group, groupIndex) => {
						const options = variants.filter(
							(variant) => variant.groupId === group.id,
						);
						if (!options.length) return null;
						return (
							<div key={group.id}>
								<div className="mb-2 flex items-center justify-between">
									<h3 className="text-sm font-black">
										{group.name || `${m.options()} ${groupIndex + 1}`}
									</h3>
									<span className="text-xs font-semibold text-muted">
										{group.displayType === 'checkboxes'
											? m.choose_any()
											: m.choose_one()}
									</span>
								</div>
								<div className="space-y-2">
									{options.map((option) => {
										const active =
											selected[group.id]?.includes(option.id) ?? false;
										return (
											<button
												key={option.id}
												type="button"
												onClick={() => {
													setSelected((current) =>
														updateVariantSelection(
															current,
															group.id,
															option.id,
															group.displayType,
														),
													);
													selectionFeedback();
												}}
												className={`flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 text-left text-sm transition ${
													active
														? 'border-brand bg-brand/5 text-brand'
														: 'border-ui-border'
												}`}
											>
												<span
													className={`grid size-5 place-items-center border ${
														group.displayType === 'checkboxes'
															? 'rounded-md'
															: 'rounded-full'
													} ${
														active
															? 'border-brand bg-brand text-white'
															: 'border-ui-border-strong'
													}`}
												>
													{active && <Check size={12} />}
												</span>
												<span className="flex-1 font-bold">{option.name}</span>
												{option.isAddonPrice && option.salePrice ? (
													<span className="text-xs text-muted">
														+{formatPrice(option.salePrice)}
													</span>
												) : null}
											</button>
										);
									})}
								</div>
							</div>
						);
					})}
				</div>
				<div className="grid grid-cols-[auto_1fr] gap-3 border-t border-ui-border bg-surface-muted p-4">
					<div className="flex items-center rounded-ui border border-ui-border bg-surface p-1">
						<button
							type="button"
							disabled={quantity === 1}
							onClick={() => setQuantity((value) => Math.max(1, value - 1))}
							className="grid size-9 place-items-center disabled:opacity-30"
						>
							<Minus size={15} />
						</button>
						<output className="w-8 text-center font-mono font-black">
							{quantity}
						</output>
						<button
							type="button"
							disabled={quantity === 20}
							onClick={() => setQuantity((value) => Math.min(20, value + 1))}
							className="grid size-9 place-items-center disabled:opacity-30"
						>
							<Plus size={15} />
						</button>
					</div>
					<button
						type="button"
						onClick={() => onAdd(chosen, quantity)}
						className="flex h-12 items-center justify-between rounded-lg bg-brand px-4 text-sm font-black text-white"
					>
						<span>{m.add_to_order()}</span>
						<span>{formatPrice(unitPrice * quantity)}</span>
					</button>
				</div>
			</div>
		</div>
	);
}

function CategoryButton({
	active,
	onClick,
	children,
	vertical = false,
}: {
	active: boolean;
	onClick: () => void;
	children: React.ReactNode;
	vertical?: boolean;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={`shrink-0 rounded-ui border text-xs font-bold transition ${
				vertical
					? 'flex min-h-10 w-full items-center px-3 text-left'
					: 'h-9 px-3'
			} ${
				active
					? 'border-brand bg-brand text-white'
					: 'border-ui-border bg-surface text-foreground hover:border-ui-border-strong'
			}`}
		>
			{children}
		</button>
	);
}
