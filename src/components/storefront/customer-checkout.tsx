import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
	Armchair,
	BadgeCheck,
	CalendarClock,
	Check,
	ChevronRight,
	LoaderCircle,
	Minus,
	Phone,
	Plus,
	ShoppingBag,
	Store,
	Truck,
	WalletCards,
	X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { getPublicMenu } from '#/data/restaurants.functions';
import { errorMessage } from '#/lib/errors';
import type { client as orpcClient } from '#/orpc/client';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

type PublicMenu = NonNullable<Awaited<ReturnType<typeof getPublicMenu>>>;
type MenuItem = PublicMenu['items'][number];
type MenuVariant = PublicMenu['variants'][number];

export type StorefrontCartLine = {
	key: string;
	item: MenuItem;
	variants: MenuVariant[];
	quantity: number;
	unitPrice: number;
};

type OrderConfirmation = Awaited<
	ReturnType<typeof orpcClient.customer.placeOrder>
>;

export function CustomerCheckout({
	data,
	cart,
	formatPrice,
	onClose,
	onChangeQuantity,
	onPlaced,
}: {
	data: PublicMenu;
	cart: StorefrontCartLine[];
	formatPrice: (price: number) => string;
	onClose: () => void;
	onChangeQuantity: (key: string, quantity: number) => void;
	onPlaced: () => void;
}) {
	const sessionQuery = useQuery(
		orpc.customer.session.queryOptions({
			input: { restaurantSlug: data.restaurant.slug },
		}),
	);
	const validateDiscount = useMutation(
		orpc.customer.validateDiscount.mutationOptions(),
	);
	const placeOrder = useMutation(orpc.customer.placeOrder.mutationOptions());
	const [type, setType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
		'takeaway',
	);
	const [tableId, setTableId] = useState('');
	const [deliveryAddress, setDeliveryAddress] = useState('');
	const [paymentProvider, setPaymentProvider] = useState('');
	const [paymentAccountId, setPaymentAccountId] = useState<string | null>(null);
	const [discountCode, setDiscountCode] = useState('');
	const [discount, setDiscount] = useState<{
		code: string;
		name: string;
		discountAmount: number;
		total: number;
	} | null>(null);
	const [discountError, setDiscountError] = useState('');
	const [notes, setNotes] = useState('');
	const [prebook, setPrebook] = useState(false);
	const [error, setError] = useState('');
	const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(
		null,
	);
	const [idempotencyKey, setIdempotencyKey] = useState(() =>
		crypto.randomUUID(),
	);
	const hasSelectableTables = useMemo(
		() =>
			data.tables.some((table) =>
				data.floors.some((floor) => floor.id === table.floorId),
			),
		[data.floors, data.tables],
	);
	const subtotal = cart.reduce(
		(total, line) => total + line.unitPrice * line.quantity,
		0,
	);
	const total = discount?.total ?? subtotal;
	const customer = sessionQuery.data?.authenticated
		? sessionQuery.data.customer
		: null;
	const methods = useMemo(
		() =>
			data.ordering.paymentMethods.filter((method) => {
				if (method.provider === 'pay_at_counter') return type !== 'delivery';
				if (method.provider === 'customer_credit')
					return Boolean(
						customer && customer.creditBalance >= total && total > 0,
					);
				return true;
			}),
		[customer, data.ordering.paymentMethods, total, type],
	);
	const checkoutBlockReason = useMemo(() => {
		if (sessionQuery.isPending) return '';
		if (!customer && type !== 'dine_in') return m.verify_phone_to_continue();
		if (!cart.length) return m.cart_empty();
		if (type === 'dine_in' && !hasSelectableTables)
			return m.dine_in_unavailable();
		if (type === 'dine_in' && !tableId) return m.select_table_to_continue();
		if (type === 'delivery' && deliveryAddress.trim().length < 5)
			return m.enter_delivery_address_to_continue();
		if (!data.ordering.isOpen && !data.ordering.nextOpeningAt)
			return m.online_ordering_unavailable();
		if (!data.ordering.isOpen && !prebook) return m.prebooking_required();
		if (!methods.length) return m.no_payment_methods_for_order_type();
		if (!paymentProvider) return m.choose_payment_method_to_continue();
		return '';
	}, [
		cart.length,
		customer,
		data.ordering.isOpen,
		data.ordering.nextOpeningAt,
		deliveryAddress,
		hasSelectableTables,
		methods.length,
		paymentProvider,
		prebook,
		sessionQuery.isPending,
		tableId,
		type,
	]);
	useEffect(() => {
		if (
			methods.some(
				(method) =>
					method.provider === paymentProvider &&
					method.accountId === paymentAccountId,
			)
		)
			return;
		setPaymentProvider(methods[0]?.provider ?? '');
		setPaymentAccountId(methods[0]?.accountId ?? null);
	}, [methods, paymentAccountId, paymentProvider]);
	const lineInputs = cart.map((line) => ({
		itemId: line.item.id,
		quantity: line.quantity,
		variantIds: line.variants.map((variant) => variant.id),
	}));
	const applyDiscount = async () => {
		setDiscountError('');
		if (!discountCode.trim()) {
			setDiscount(null);
			return;
		}
		try {
			const result = await validateDiscount.mutateAsync({
				restaurantSlug: data.restaurant.slug,
				branchSlug: data.branch.slug,
				code: discountCode,
				lines: lineInputs,
			});
			setDiscount(result);
		} catch (cause) {
			setDiscount(null);
			setDiscountError(errorMessage(cause, m.unable_validate_discount()));
		}
	};
	const place = async () => {
		setError('');
		if (checkoutBlockReason) {
			setError(checkoutBlockReason);
			return;
		}
		try {
			const result = await placeOrder.mutateAsync({
				restaurantSlug: data.restaurant.slug,
				branchSlug: data.branch.slug,
				idempotencyKey,
				type,
				tableId: tableId || null,
				deliveryAddress,
				paymentProvider: paymentProvider as
					| 'cash'
					| 'pay_at_counter'
					| 'customer_credit'
					| 'evc_plus'
					| 'edahab',
				paymentAccountId,
				discountCode: discount?.code ?? '',
				notes,
				prebookWhenClosed: prebook,
				lines: lineInputs,
			});
			setConfirmation(result);
			onPlaced();
			setIdempotencyKey(crypto.randomUUID());
		} catch (cause) {
			setError(errorMessage(cause, m.unable_place_order()));
		}
	};

	if (confirmation)
		return (
			<div className="fixed inset-0 z-50 grid place-items-end bg-black/55 sm:place-items-center sm:p-4">
				<div className="w-full max-w-md rounded-t-ui bg-surface p-6 text-foreground shadow-2xl sm:rounded-ui">
					<span className="mx-auto grid size-14 place-items-center rounded-ui bg-success-tint text-success">
						<BadgeCheck size={28} />
					</span>
					<h2 className="mt-4 text-center text-xl font-black">
						{confirmation.scheduledFor
							? m.order_scheduled()
							: confirmation.paymentStatus === 'awaiting_payment'
								? m.awaiting_payment()
								: m.order_received()}
					</h2>
					<p className="mt-2 text-center text-sm text-muted">
						{m.order_reference()}: {confirmation.orderRef}
					</p>
					{confirmation.instruction?.type === 'ussd' ? (
						<div className="mt-5 rounded-ui border border-ui-border bg-info-tint p-4">
							<div className="flex items-center gap-3">
								<WalletCards className="text-brand" size={21} />
								<div className="min-w-0 flex-1">
									<p className="font-bold">{confirmation.instruction.label}</p>
									<p className="truncate font-mono text-xs text-muted">
										{confirmation.instruction.dialCode}
									</p>
								</div>
							</div>
							<a
								href={confirmation.instruction.dialUri}
								className="ui-button ui-button--primary mt-4 w-full"
							>
								<Phone size={16} /> {m.dial_to_pay()}
							</a>
							<p className="mt-3 text-xs leading-5 text-muted">
								{m.wallet_pending_hint()}
							</p>
						</div>
					) : null}
					<div
						className={`mt-5 grid gap-2 ${customer ? 'grid-cols-2' : 'grid-cols-1'}`}
					>
						<button
							type="button"
							onClick={onClose}
							className="ui-button ui-button--secondary w-full"
						>
							{m.done()}
						</button>
						{customer ? (
							<Link
								to="/r/$restaurantSlug/account"
								params={{ restaurantSlug: data.restaurant.slug }}
								search={{ branch: data.branch.slug }}
								className="ui-button ui-button--primary w-full"
							>
								{m.go_to_account()} <ChevronRight size={15} />
							</Link>
						) : null}
					</div>
				</div>
			</div>
		);

	return (
		<div className="fixed inset-0 z-50 bg-black/55">
			<aside className="ml-auto flex h-full w-full max-w-lg flex-col overflow-hidden bg-surface text-foreground shadow-2xl">
				<header className="flex items-center justify-between border-b border-ui-border p-4">
					<div>
						<p className="text-xs font-bold uppercase tracking-wider text-brand">
							{m.secure_checkout()}
						</p>
						<h2 className="mt-1 font-black">{m.your_order()}</h2>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="grid size-10 place-items-center rounded-ui bg-surface-muted text-muted hover:text-foreground"
						aria-label={m.close()}
					>
						<X size={17} />
					</button>
				</header>

				<div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
					<OrderLines
						cart={cart}
						formatPrice={formatPrice}
						onChangeQuantity={(key, quantity) => {
							setDiscount(null);
							onChangeQuantity(key, quantity);
						}}
					/>

					{sessionQuery.isPending ? (
						<div className="grid min-h-32 place-items-center rounded-ui border border-ui-border">
							<LoaderCircle className="animate-spin text-brand" size={20} />
						</div>
					) : sessionQuery.isError ? (
						<section
							role="alert"
							className="rounded-ui border border-accent/30 bg-accent-tint p-4"
						>
							<p className="text-sm font-bold">
								{m.unable_load_secure_checkout()}
							</p>
							<p className="mt-1 text-xs leading-5 text-muted">
								{m.unable_load_secure_checkout_description()}
							</p>
							<button
								type="button"
								onClick={() => void sessionQuery.refetch()}
								className="ui-button ui-button--secondary mt-3"
							>
								{m.try_again()}
							</button>
						</section>
					) : (
						<>
							{customer ? (
								<section className="flex items-center gap-3 rounded-ui border border-success/25 bg-success-tint p-3">
									<span className="grid size-9 place-items-center rounded-ui bg-success text-white">
										<Check size={17} />
									</span>
									<div className="min-w-0 flex-1">
										<p className="truncate text-sm font-bold">
											{m.signed_in_as({ name: customer.name })}
										</p>
										<p className="truncate text-xs text-muted">
											{customer.phone}
										</p>
									</div>
									<Link
										to="/r/$restaurantSlug/account"
										params={{ restaurantSlug: data.restaurant.slug }}
										search={{ branch: data.branch.slug }}
										className="text-xs font-bold text-brand"
									>
										{m.account()}
									</Link>
								</section>
							) : (
								<section className="rounded-ui border border-brand/25 bg-info-tint p-4">
									<p className="text-sm font-bold">{m.guest_checkout()}</p>
									<p className="mt-1 text-xs leading-5 text-muted">
										{m.guest_checkout_description()}
									</p>
								</section>
							)}

							<FulfillmentFields
								data={data}
								type={type}
								tableId={tableId}
								deliveryAddress={deliveryAddress}
								onTypeChange={(value) => {
									setError('');
									setType(value);
								}}
								onTableChange={(value) => {
									setError('');
									setTableId(value);
								}}
								onAddressChange={(value) => {
									setError('');
									setDeliveryAddress(value);
								}}
							/>

							{!customer && type !== 'dine_in' ? (
								<CustomerPhoneSignIn restaurantSlug={data.restaurant.slug} />
							) : (
								<>
									{!data.ordering.isOpen && data.ordering.nextOpeningAt ? (
										<label className="flex cursor-pointer gap-3 rounded-ui border border-brand/25 bg-info-tint p-4">
											<input
												type="checkbox"
												checked={prebook}
												onChange={(event) => {
													setError('');
													setPrebook(event.target.checked);
												}}
												className="mt-0.5 size-4 accent-brand"
											/>
											<CalendarClock
												size={19}
												className="shrink-0 text-brand"
											/>
											<span>
												<span className="block text-sm font-bold">
													{m.prebook_order()}
												</span>
												<span className="mt-1 block text-xs leading-5 text-muted">
													{m.prebook_order_description({
														time: new Intl.DateTimeFormat(undefined, {
															timeZone: data.branch.timeZone,
															weekday: 'long',
															month: 'short',
															day: 'numeric',
															hour: 'numeric',
															minute: '2-digit',
															hour12: data.branch.timeFormat === '12h',
														}).format(new Date(data.ordering.nextOpeningAt)),
													})}
												</span>
											</span>
										</label>
									) : null}
									{!data.ordering.isOpen && !data.ordering.nextOpeningAt ? (
										<output className="rounded-ui border border-accent/30 bg-accent-tint p-4">
											<p className="text-sm font-bold">
												{m.online_ordering_unavailable()}
											</p>
											<p className="mt-1 text-xs leading-5 text-muted">
												{m.online_ordering_unavailable_description()}
											</p>
										</output>
									) : null}

									<section>
										<h3 className="text-sm font-black">{m.payment_method()}</h3>
										{methods.length ? (
											<div className="mt-2 grid gap-2 sm:grid-cols-2">
												{methods.map((method) => (
													<button
														key={`${method.provider}:${method.accountId ?? 'none'}`}
														type="button"
														aria-pressed={
															paymentProvider === method.provider &&
															paymentAccountId === method.accountId
														}
														onClick={() => {
															setError('');
															setPaymentProvider(method.provider);
															setPaymentAccountId(method.accountId);
														}}
														className={`flex min-h-14 items-center gap-3 rounded-ui border px-3 text-left text-sm font-bold transition ${
															paymentProvider === method.provider &&
															paymentAccountId === method.accountId
																? 'border-brand bg-info-tint text-brand'
																: 'border-ui-border bg-surface'
														}`}
													>
														<WalletCards size={17} />
														<span className="min-w-0 flex-1">
															<span className="block truncate">
																{paymentLabel(method.provider, method.label)}
															</span>
															{method.provider === 'customer_credit' &&
															customer ? (
																<span className="block text-xs font-normal text-muted">
																	{m.account_credit_balance({
																		amount: formatPrice(customer.creditBalance),
																	})}
																</span>
															) : method.accountLabel ? (
																<span className="block truncate text-xs font-normal text-muted">
																	{method.accountLabel}
																</span>
															) : null}
														</span>
														{paymentProvider === method.provider &&
														paymentAccountId === method.accountId ? (
															<Check size={15} />
														) : null}
													</button>
												))}
											</div>
										) : (
											<div className="mt-2 rounded-ui border border-dashed border-ui-border bg-surface-muted p-4">
												<p className="text-sm font-bold">
													{m.no_payment_methods_for_order_type()}
												</p>
												<p className="mt-1 text-xs leading-5 text-muted">
													{type === 'delivery'
														? m.no_delivery_payment_methods_description()
														: m.no_payment_methods_description()}
												</p>
											</div>
										)}
									</section>

									<section className="rounded-ui border border-ui-border p-4">
										<label
											htmlFor="customer-discount-code"
											className="block text-sm font-bold"
										>
											{m.discount_code()}
										</label>
										<div className="mt-2 flex gap-2">
											<input
												id="customer-discount-code"
												value={discountCode}
												onChange={(event) => {
													setDiscountCode(event.target.value.toUpperCase());
													setDiscount(null);
													setDiscountError('');
												}}
												aria-invalid={Boolean(discountError)}
												className="ui-control min-w-0 flex-1 uppercase"
											/>
											<button
												type="button"
												disabled={
													validateDiscount.isPending || !discountCode.trim()
												}
												onClick={() => void applyDiscount()}
												className="ui-button ui-button--secondary"
											>
												{validateDiscount.isPending ? (
													<LoaderCircle size={15} className="animate-spin" />
												) : null}
												{m.apply()}
											</button>
										</div>
										<p
											role={discountError ? 'alert' : undefined}
											data-error={Boolean(discountError)}
											className={`ui-field-feedback ${
												discount && !discountError ? 'text-success' : ''
											}`}
										>
											{discountError ||
												(discount
													? `${m.discount_applied()} · -${formatPrice(
															discount.discountAmount,
														)}`
													: '\u00A0')}
										</p>
									</section>

									<label className="block text-sm font-bold">
										{m.order_notes()} ({m.optional()})
										<textarea
											value={notes}
											onChange={(event) => setNotes(event.target.value)}
											maxLength={300}
											className="ui-control mt-2 min-h-20 resize-y py-3"
										/>
									</label>
								</>
							)}
						</>
					)}
				</div>

				<footer className="border-t border-ui-border bg-surface-muted p-4">
					<div className="mb-3 flex items-end justify-between">
						<div>
							<p className="text-xs font-bold text-muted">{m.total()}</p>
							{discount ? (
								<p className="mt-1 text-xs text-muted line-through">
									{formatPrice(subtotal)}
								</p>
							) : null}
						</div>
						<p className="font-mono text-2xl font-black">
							{formatPrice(total)}
						</p>
					</div>
					<p
						role={error ? 'alert' : 'status'}
						aria-live="polite"
						data-error={Boolean(error)}
						className="mb-2 min-h-8 text-xs font-semibold leading-4 text-muted data-[error=true]:text-accent"
					>
						{error || checkoutBlockReason || '\u00A0'}
					</p>
					<button
						type="button"
						disabled={Boolean(checkoutBlockReason) || placeOrder.isPending}
						onClick={() => void place()}
						className="ui-button ui-button--primary h-12 w-full"
					>
						{placeOrder.isPending ? (
							<LoaderCircle size={17} className="animate-spin" />
						) : (
							<ShoppingBag size={17} />
						)}
						{placeOrder.isPending ? m.placing_order() : m.place_order()}
					</button>
				</footer>
			</aside>
		</div>
	);
}

function OrderLines({
	cart,
	formatPrice,
	onChangeQuantity,
}: {
	cart: StorefrontCartLine[];
	formatPrice: (price: number) => string;
	onChangeQuantity: (key: string, quantity: number) => void;
}) {
	if (!cart.length)
		return (
			<div className="grid min-h-32 place-items-center rounded-ui border border-dashed border-ui-border bg-surface-muted p-4 text-center">
				<div>
					<ShoppingBag className="mx-auto text-muted" size={22} />
					<p className="mt-2 text-sm font-bold">{m.cart_empty()}</p>
					<p className="mt-1 text-xs text-muted">{m.add_items_to_continue()}</p>
				</div>
			</div>
		);

	return (
		<div className="space-y-2">
			{cart.map((line) => (
				<div
					key={line.key}
					className="flex items-center gap-3 rounded-ui border border-ui-border p-3"
				>
					<div className="min-w-0 flex-1">
						<p className="truncate text-sm font-black">{line.item.name}</p>
						{line.variants.length ? (
							<p className="mt-1 truncate text-xs text-muted">
								{line.variants.map((variant) => variant.name).join(', ')}
							</p>
						) : null}
						<p className="mt-1 font-mono text-xs font-bold">
							{formatPrice(line.unitPrice * line.quantity)}
						</p>
					</div>
					<div className="flex items-center rounded-ui border border-ui-border p-1">
						<button
							type="button"
							onClick={() => onChangeQuantity(line.key, line.quantity - 1)}
							className="grid size-8 place-items-center"
							aria-label={m.decrease_quantity()}
						>
							<Minus size={13} />
						</button>
						<span className="w-7 text-center font-mono text-sm font-black">
							{line.quantity}
						</span>
						<button
							type="button"
							disabled={line.quantity >= 20}
							onClick={() => onChangeQuantity(line.key, line.quantity + 1)}
							className="grid size-8 place-items-center disabled:opacity-40"
							aria-label={m.increase_quantity()}
						>
							<Plus size={13} />
						</button>
					</div>
				</div>
			))}
		</div>
	);
}

function FulfillmentFields({
	data,
	type,
	tableId,
	deliveryAddress,
	onTypeChange,
	onTableChange,
	onAddressChange,
}: {
	data: PublicMenu;
	type: 'dine_in' | 'takeaway' | 'delivery';
	tableId: string;
	deliveryAddress: string;
	onTypeChange: (value: 'dine_in' | 'takeaway' | 'delivery') => void;
	onTableChange: (value: string) => void;
	onAddressChange: (value: string) => void;
}) {
	const hasSelectableTables = data.tables.some((table) =>
		data.floors.some((floor) => floor.id === table.floorId),
	);

	return (
		<section>
			<h3 className="text-sm font-black">{m.order_type()}</h3>
			<div className="mt-2 grid grid-cols-3 gap-2">
				{(
					[
						['dine_in', m.dine_in(), Armchair],
						['takeaway', m.takeaway(), Store],
						['delivery', m.delivery(), Truck],
					] as const
				).map(([value, label, Icon]) => (
					<button
						key={value}
						type="button"
						disabled={value === 'dine_in' && !hasSelectableTables}
						aria-pressed={type === value}
						onClick={() => onTypeChange(value)}
						className={`min-h-16 rounded-ui border p-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-45 ${
							type === value
								? 'border-brand bg-info-tint text-brand'
								: 'border-ui-border text-muted'
						}`}
					>
						<Icon className="mx-auto mb-1.5" size={17} />
						{label}
					</button>
				))}
			</div>
			{!hasSelectableTables ? (
				<p className="ui-field-feedback">{m.dine_in_unavailable()}</p>
			) : null}
			{type === 'dine_in' ? (
				<label className="mt-3 block text-sm font-bold">
					{m.table()}
					<select
						value={tableId}
						onChange={(event) => onTableChange(event.target.value)}
						className="ui-control mt-2"
					>
						<option value="">{m.choose_table()}</option>
						{data.floors.map((floor) => (
							<optgroup key={floor.id} label={floor.name}>
								{data.tables
									.filter((table) => table.floorId === floor.id)
									.map((table) => (
										<option key={table.id} value={table.id}>
											{floor.name} · {table.name}
										</option>
									))}
							</optgroup>
						))}
					</select>
				</label>
			) : null}
			{type === 'delivery' ? (
				<label className="mt-3 block text-sm font-bold">
					{m.delivery_address()}
					<textarea
						value={deliveryAddress}
						onChange={(event) => onAddressChange(event.target.value)}
						maxLength={300}
						aria-invalid={
							deliveryAddress.length > 0 && deliveryAddress.trim().length < 5
						}
						placeholder={m.enter_delivery_address()}
						className="ui-control mt-2 min-h-20 resize-y py-3"
					/>
					<span className="ui-field-feedback">
						{deliveryAddress.length > 0 && deliveryAddress.trim().length < 5
							? m.enter_delivery_address_to_continue()
							: '\u00A0'}
					</span>
				</label>
			) : null}
		</section>
	);
}

function paymentLabel(provider: string, fallback: string) {
	if (provider === 'pay_at_counter') return m.pay_at_cashier();
	if (provider === 'customer_credit') return m.customer_credit();
	return fallback;
}

export function CustomerPhoneSignIn({
	restaurantSlug,
}: {
	restaurantSlug: string;
}) {
	const queryClient = useQueryClient();
	const requestCode = useMutation(orpc.customer.requestOtp.mutationOptions());
	const verifyCode = useMutation(orpc.customer.verifyOtp.mutationOptions());
	const [phone, setPhone] = useState('');
	const [challenge, setChallenge] = useState<{
		id: string;
		maskedPhone: string;
	} | null>(null);
	const [code, setCode] = useState('');
	const [displayName, setDisplayName] = useState('');
	const [error, setError] = useState('');
	const [resendSeconds, setResendSeconds] = useState(0);
	useEffect(() => {
		if (resendSeconds <= 0) return;
		const timeout = window.setTimeout(
			() => setResendSeconds((current) => Math.max(0, current - 1)),
			1_000,
		);
		return () => window.clearTimeout(timeout);
	}, [resendSeconds]);
	const sendCode = async () => {
		setError('');
		try {
			const result = await requestCode.mutateAsync({
				restaurantSlug,
				phone,
			});
			setChallenge({
				id: result.challengeId,
				maskedPhone: result.maskedPhone,
			});
			setCode('');
			setResendSeconds(60);
		} catch (cause) {
			setError(errorMessage(cause, m.unable_request_code()));
		}
	};
	const verify = async () => {
		if (!challenge) return;
		setError('');
		try {
			await verifyCode.mutateAsync({
				restaurantSlug,
				challengeId: challenge.id,
				code,
				displayName,
			});
			await queryClient.invalidateQueries({
				queryKey: orpc.customer.session.key(),
			});
			await queryClient.invalidateQueries({
				queryKey: orpc.customer.accountOverview.key(),
			});
		} catch (cause) {
			setError(errorMessage(cause, m.unable_verify_code()));
		}
	};
	const changePhone = () => {
		setChallenge(null);
		setCode('');
		setError('');
		setResendSeconds(0);
		requestCode.reset();
		verifyCode.reset();
	};
	return (
		<section className="rounded-ui border border-ui-border bg-surface-muted p-4">
			<h3 className="font-bold">{m.verify_phone()}</h3>
			<p className="mt-1 text-xs leading-5 text-muted">
				{m.verify_phone_description()}
			</p>
			{challenge ? (
				<div className="mt-4 space-y-3">
					<p className="text-xs font-semibold text-success">
						{m.code_sent_to({ phone: challenge.maskedPhone })}
					</p>
					<label className="block text-sm font-semibold">
						{m.verification_code()}
						<input
							value={code}
							onChange={(event) => {
								setError('');
								setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
							}}
							inputMode="numeric"
							autoComplete="one-time-code"
							autoFocus
							aria-invalid={Boolean(error)}
							placeholder={m.enter_six_digit_code()}
							className="ui-control mt-2 font-mono tracking-[0.3em]"
						/>
					</label>
					<label className="block text-sm font-semibold">
						{m.name()} ({m.optional()})
						<input
							value={displayName}
							onChange={(event) => {
								setError('');
								setDisplayName(event.target.value);
							}}
							autoComplete="name"
							maxLength={100}
							className="ui-control mt-2"
						/>
					</label>
					<div className="grid grid-cols-2 gap-2">
						<button
							type="button"
							disabled={requestCode.isPending}
							onClick={changePhone}
							className="ui-button ui-button--secondary"
						>
							{m.change_phone_number()}
						</button>
						<button
							type="button"
							disabled={requestCode.isPending || resendSeconds > 0}
							onClick={() => void sendCode()}
							className="ui-button ui-button--secondary"
						>
							{requestCode.isPending ? (
								<LoaderCircle size={15} className="animate-spin" />
							) : null}
							{resendSeconds > 0
								? m.resend_code_in({ seconds: resendSeconds })
								: m.resend_code()}
						</button>
					</div>
				</div>
			) : (
				<label className="mt-4 block text-sm font-semibold">
					{m.phone()}
					<div className="relative mt-2">
						<Phone
							size={15}
							className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"
						/>
						<input
							value={phone}
							onChange={(event) => {
								setError('');
								setPhone(event.target.value);
							}}
							type="tel"
							inputMode="tel"
							autoComplete="tel"
							autoFocus
							aria-invalid={Boolean(error)}
							placeholder={m.phone_number_placeholder()}
							className="ui-control pl-9"
						/>
					</div>
				</label>
			)}
			<p
				role={error ? 'alert' : undefined}
				data-error={Boolean(error)}
				className="ui-field-feedback"
			>
				{error || '\u00A0'}
			</p>
			<button
				type="button"
				disabled={
					requestCode.isPending ||
					verifyCode.isPending ||
					(challenge ? code.length !== 6 : phone.trim().length < 7)
				}
				onClick={() => void (challenge ? verify() : sendCode())}
				className="ui-button ui-button--primary mt-2 w-full"
			>
				{requestCode.isPending || verifyCode.isPending ? (
					<LoaderCircle size={16} className="animate-spin" />
				) : null}
				{challenge ? m.verify_code() : m.send_code()}
			</button>
		</section>
	);
}
