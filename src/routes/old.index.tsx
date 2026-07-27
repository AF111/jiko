import { useForm } from '@tanstack/react-form';
import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import {
	BadgeCheck,
	Braces,
	Building2,
	Check,
	Cloud,
	Globe2,
	Loader2,
	Mail,
	MenuSquare,
	MessageSquareQuote,
	PackageCheck,
	ShieldCheck,
	Sparkles,
	UsersRound,
	Zap,
} from 'lucide-react';
import { useId, useState } from 'react';
import {
	MarketingFooter,
	MarketingHeader,
} from '#/components/marketing/marketing-shell';
import { joinWaitlist } from '#/data/waitlist.functions';
import { m } from '#/paraglide/messages';

const description =
	'Jiko is the Somali-first restaurant operating platform for digital menus, inventory, branches, customers, staff, discounts and modern restaurant automation.';

export const Route = createFileRoute('/old/')({
	head: () => ({
		meta: [
			{ title: m.waitlist_meta_title() },
			{ name: 'description', content: m.waitlist_meta_description() },
			{
				name: 'keywords',
				content:
					'Somali restaurant software, restaurant management Somalia, digital menu, QR menu, restaurant inventory, multi branch restaurant, restaurant automation, cafe management',
			},
			{ name: 'robots', content: 'noindex, nofollow' },
			{ property: 'og:type', content: 'website' },
			{ property: 'og:site_name', content: 'Jiko' },
			{ property: 'og:title', content: m.waitlist_meta_title() },
			{ property: 'og:description', content: m.waitlist_meta_description() },
			{ property: 'og:locale', content: 'en_US' },
			{ name: 'twitter:card', content: 'summary_large_image' },
			{ name: 'twitter:title', content: m.waitlist_meta_title() },
			{ name: 'twitter:description', content: m.waitlist_meta_description() },
		],
		scripts: [
			{
				type: 'application/ld+json',
				children: JSON.stringify({
					'@context': 'https://schema.org',
					'@type': 'SoftwareApplication',
					name: 'Jiko',
					applicationCategory: 'BusinessApplication',
					operatingSystem: 'Web',
					description,
					audience: {
						'@type': 'Audience',
						audienceType: 'Restaurants, cafés and food businesses',
					},
				}),
			},
		],
	}),
	component: WaitlistPage,
});

const features = [
	{
		icon: MenuSquare,
		title: m.waitlist_feature_menu_title,
		description: m.waitlist_feature_menu_description,
	},
	{
		icon: PackageCheck,
		title: m.waitlist_feature_inventory_title,
		description: m.waitlist_feature_inventory_description,
	},
	{
		icon: Building2,
		title: m.waitlist_feature_branches_title,
		description: m.waitlist_feature_branches_description,
	},
	{
		icon: UsersRound,
		title: m.waitlist_feature_people_title,
		description: m.waitlist_feature_people_description,
	},
	{
		icon: Globe2,
		title: m.waitlist_feature_language_title,
		description: m.waitlist_feature_language_description,
	},
	{
		icon: Braces,
		title: m.waitlist_feature_api_title,
		description: m.waitlist_feature_api_description,
	},
] as const;

function WaitlistForm({ compact = false }: { compact?: boolean }) {
	const submitWaitlist = useServerFn(joinWaitlist);
	const emailId = useId();
	const [result, setResult] = useState<'idle' | 'success' | 'error'>('idle');
	const form = useForm({
		defaultValues: { email: '' },
		onSubmit: async ({ value }) => {
			setResult('idle');
			try {
				await submitWaitlist({ data: { email: value.email } });
				setResult('success');
				form.reset();
			} catch {
				setResult('error');
			}
		},
	});

	if (result === 'success') {
		return (
			<output className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-left text-emerald-900">
				<BadgeCheck className="mt-0.5 shrink-0" size={20} />
				<div>
					<p className="font-black">{m.waitlist_success_title()}</p>
					<p className="mt-0.5 text-sm text-emerald-800">
						{m.waitlist_success()}
					</p>
				</div>
			</output>
		);
	}

	return (
		<div>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					form.handleSubmit();
				}}
				className={
					compact
						? 'flex flex-col gap-2 sm:flex-row'
						: 'rounded-[1.4rem] border border-[#d8ddd7] bg-white p-2 shadow-xl shadow-[#1e3528]/10 sm:flex'
				}
			>
				<form.Field
					name="email"
					validators={{
						onBlur: ({ value }) =>
							/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
								? undefined
								: m.valid_email_required(),
					}}
				>
					{(field) => (
						<div className="min-w-0 flex-1">
							<label className="sr-only" htmlFor={emailId}>
								{m.work_email()}
							</label>
							<div className="relative">
								<Mail
									size={17}
									className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8a958d]"
								/>
								<input
									id={emailId}
									name={field.name}
									type="email"
									autoComplete="email"
									required
									value={field.state.value}
									onBlur={field.handleBlur}
									onChange={(event) => field.handleChange(event.target.value)}
									placeholder={m.email_placeholder()}
									className={`h-12 w-full rounded-xl bg-white pl-11 pr-4 text-sm font-medium outline-none placeholder:text-[#9ba49d] focus:ring-2 focus:ring-[#ec6b2d]/25 ${compact ? 'border border-[#d8ddd7]' : ''}`}
								/>
							</div>
							{field.state.meta.errors[0] && (
								<p className="px-2 pt-1 text-xs font-semibold text-red-600">
									{String(field.state.meta.errors[0])}
								</p>
							)}
						</div>
					)}
				</form.Field>
				<form.Subscribe
					selector={(state) => [state.canSubmit, state.isSubmitting]}
				>
					{([canSubmit, isSubmitting]) => (
						<button
							type="submit"
							disabled={!canSubmit || isSubmitting}
							className="inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#ec6b2d] px-5 text-sm font-black text-white shadow-lg shadow-orange-950/15 transition hover:-translate-y-0.5 hover:bg-[#d95c25] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
						>
							{isSubmitting ? (
								<Loader2 size={16} className="animate-spin" />
							) : (
								<Sparkles size={16} />
							)}
							{isSubmitting ? m.please_wait() : m.join_waitlist()}
						</button>
					)}
				</form.Subscribe>
			</form>
			{result === 'error' && (
				<p className="mt-2 text-sm font-semibold text-red-600" role="alert">
					{m.waitlist_error()}
				</p>
			)}
			<p className="mt-3 text-xs leading-5 text-[#7b867e]">
				<ShieldCheck size={13} className="mr-1 inline" />
				{m.waitlist_privacy()}
			</p>
		</div>
	);
}

function OperationsPreview() {
	return (
		<div className="relative mx-auto w-full max-w-xl lg:ml-auto">
			<div className="absolute -inset-8 rounded-full bg-[#ec6b2d]/15 blur-3xl" />
			<div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-[#14251b] p-3 shadow-2xl shadow-[#14251b]/30">
				<div className="overflow-hidden rounded-[1.4rem] bg-[#f7f7f3]">
					<div className="flex items-center justify-between border-b border-[#e6e8e3] bg-white px-5 py-4">
						<div className="flex items-center gap-3">
							<span className="grid size-9 place-items-center rounded-xl bg-[#ec6b2d] font-black text-white">
								J
							</span>
							<div>
								<p className="text-sm font-black">{m.operations_overview()}</p>
								<p className="text-[10px] font-bold uppercase tracking-wider text-[#8a958d]">
									{m.primary_branch()}
								</p>
							</div>
						</div>
						<span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black text-emerald-700">
							<span className="size-1.5 rounded-full bg-emerald-500" />
							{m.menu_live()}
						</span>
					</div>
					<div className="grid grid-cols-2 gap-3 p-4">
						{[
							[m.items(), '48', '+6'],
							[m.categories(), '9', m.organized()],
							[m.customers(), '1,284', '+12%'],
							[m.branches(), '3', m.connected()],
						].map(([label, value, detail]) => (
							<div
								key={label}
								className="rounded-2xl border border-[#e4e7e1] bg-white p-4"
							>
								<p className="text-xs font-bold text-[#7a857d]">{label}</p>
								<div className="mt-2 flex items-end justify-between gap-2">
									<p className="text-2xl font-black">{value}</p>
									<p className="text-[10px] font-bold text-emerald-600">
										{detail}
									</p>
								</div>
							</div>
						))}
					</div>
					<div className="mx-4 mb-4 rounded-2xl bg-[#fff3eb] p-4">
						<div className="flex items-center justify-between">
							<p className="text-xs font-black">{m.automation_activity()}</p>
							<Zap size={15} className="text-[#ec6b2d]" />
						</div>
						<div className="mt-3 space-y-2">
							{[
								m.activity_menu_updated(),
								m.activity_stock_synced(),
								m.activity_discount_scheduled(),
							].map((item) => (
								<div
									key={item}
									className="flex items-center gap-2 text-xs text-[#5f6d63]"
								>
									<Check size={13} className="text-emerald-600" />
									{item}
								</div>
							))}
						</div>
					</div>
				</div>
			</div>
			<div className="absolute -bottom-6 -left-3 rounded-2xl border border-[#dfe4de] bg-white p-4 shadow-xl sm:-left-8">
				<div className="flex items-center gap-3">
					<span className="grid size-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
						<Cloud size={17} />
					</span>
					<div>
						<p className="text-xs font-black">{m.edge_ready()}</p>
						<p className="text-[10px] text-[#7b867e]">{m.fast_everywhere()}</p>
					</div>
				</div>
			</div>
		</div>
	);
}

function WaitlistPage() {
	return (
		<div className="min-h-screen overflow-hidden bg-[#f7f5ef] text-[#17211b]">
			<div className="relative">
				<div className="pointer-events-none absolute inset-x-0 top-0 h-[46rem] bg-[radial-gradient(circle_at_70%_20%,rgba(236,107,45,.18),transparent_32%),radial-gradient(circle_at_10%_0%,rgba(42,101,65,.12),transparent_30%)]" />
				<MarketingHeader />
				<main>
					<section className="relative mx-auto grid max-w-7xl items-center gap-16 px-5 pb-28 pt-14 sm:px-8 sm:pt-20 lg:grid-cols-[1.05fr_.95fr] lg:pt-24">
						<div>
							<div className="inline-flex items-center gap-2 rounded-full border border-[#ec6b2d]/20 bg-[#fff4ec] px-3 py-1.5 text-xs font-black uppercase tracking-wider text-[#c64e1d]">
								<span className="relative flex size-2">
									<span className="absolute inline-flex size-full animate-ping rounded-full bg-[#ec6b2d] opacity-50" />
									<span className="relative inline-flex size-2 rounded-full bg-[#ec6b2d]" />
								</span>
								{m.waitlist_eyebrow()}
							</div>
							<h1 className="mt-7 max-w-3xl font-display text-5xl font-bold leading-[0.98] tracking-[-0.04em] sm:text-7xl lg:text-[5.4rem]">
								{m.waitlist_title()}{' '}
								<span className="text-[#df6127]">
									{m.waitlist_title_accent()}
								</span>
							</h1>
							<p className="mt-7 max-w-2xl text-lg leading-8 text-[#5e6d62] sm:text-xl">
								{m.waitlist_intro()}
							</p>
							<div className="mt-9 max-w-xl">
								<WaitlistForm />
							</div>
							<div className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-sm font-bold text-[#59675d]">
								{[
									m.no_card_required(),
									m.founding_access(),
									m.somali_english(),
								].map((item) => (
									<span key={item} className="flex items-center gap-2">
										<Check size={15} className="text-emerald-600" />
										{item}
									</span>
								))}
							</div>
						</div>
						<OperationsPreview />
					</section>

					<section className="border-y border-[#dfe3dc] bg-white/65">
						<div className="mx-auto grid max-w-7xl gap-px px-5 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
							{[
								[
									BadgeCheck,
									m.trust_somali_title(),
									m.trust_somali_description(),
								],
								[
									ShieldCheck,
									m.trust_control_title(),
									m.trust_control_description(),
								],
								[Cloud, m.trust_edge_title(), m.trust_edge_description()],
								[
									MessageSquareQuote,
									m.trust_operator_title(),
									m.trust_operator_description(),
								],
							].map(([Icon, title, detail]) => {
								const TrustIcon = Icon as typeof BadgeCheck;
								return (
									<div
										key={String(title)}
										className="flex gap-3 border-[#e3e6e1] py-6 sm:px-5 sm:[&:not(:first-child)]:border-l"
									>
										<TrustIcon
											size={19}
											className="mt-0.5 shrink-0 text-[#df6127]"
										/>
										<div>
											<p className="text-sm font-black">{String(title)}</p>
											<p className="mt-1 text-xs leading-5 text-[#768179]">
												{String(detail)}
											</p>
										</div>
									</div>
								);
							})}
						</div>
					</section>

					<section
						id="features"
						className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32"
					>
						<div className="max-w-3xl">
							<p className="text-sm font-black uppercase tracking-[0.18em] text-[#d95c25]">
								{m.platform_eyebrow()}
							</p>
							<h2 className="mt-4 font-display text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
								{m.platform_title()}
							</h2>
							<p className="mt-5 text-lg leading-8 text-[#637066]">
								{m.platform_description()}
							</p>
						</div>
						<div className="mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
							{features.map(
								({ icon: Icon, title, description: detail }, index) => (
									<article
										key={title()}
										className="group rounded-[1.6rem] border border-[#dfe3dd] bg-white p-6 transition hover:-translate-y-1 hover:border-[#ec6b2d]/35 hover:shadow-xl hover:shadow-[#1d3326]/5"
									>
										<div className="flex items-start justify-between">
											<span className="grid size-11 place-items-center rounded-2xl bg-[#fff1e8] text-[#dc5d24] transition group-hover:bg-[#ec6b2d] group-hover:text-white">
												<Icon size={20} />
											</span>
											<span className="font-mono text-xs text-[#abb2ac]">
												0{index + 1}
											</span>
										</div>
										<h3 className="mt-6 text-xl font-black">{title()}</h3>
										<p className="mt-3 text-sm leading-7 text-[#69766d]">
											{detail()}
										</p>
									</article>
								),
							)}
						</div>
					</section>

					<section className="bg-[#15241b] py-24 text-white sm:py-32">
						<div className="mx-auto grid max-w-7xl gap-14 px-5 sm:px-8 lg:grid-cols-[.8fr_1.2fr]">
							<div>
								<p className="text-sm font-black uppercase tracking-[0.18em] text-orange-300">
									{m.automation_eyebrow()}
								</p>
								<h2 className="mt-4 font-display text-4xl font-bold leading-tight sm:text-5xl">
									{m.automation_title()}
								</h2>
								<p className="mt-5 text-base leading-8 text-white/60">
									{m.automation_description()}
								</p>
							</div>
							<div className="space-y-3">
								{[
									[
										m.automation_step_one_title(),
										m.automation_step_one_description(),
									],
									[
										m.automation_step_two_title(),
										m.automation_step_two_description(),
									],
									[
										m.automation_step_three_title(),
										m.automation_step_three_description(),
									],
								].map(([title, detail], index) => (
									<div
										key={title}
										className="flex gap-5 rounded-2xl border border-white/10 bg-white/[0.04] p-5"
									>
										<span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#ec6b2d] text-sm font-black">
											{index + 1}
										</span>
										<div>
											<p className="font-black">{title}</p>
											<p className="mt-1.5 text-sm leading-6 text-white/55">
												{detail}
											</p>
										</div>
									</div>
								))}
							</div>
						</div>
					</section>

					<section className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
						<div className="grid gap-12 lg:grid-cols-[.8fr_1.2fr]">
							<div>
								<p className="text-sm font-black uppercase tracking-[0.18em] text-[#d95c25]">
									{m.operator_feedback_eyebrow()}
								</p>
								<h2 className="mt-4 font-display text-4xl font-bold leading-tight sm:text-5xl">
									{m.operator_feedback_title()}
								</h2>
								<p className="mt-5 text-base leading-8 text-[#637066]">
									{m.operator_feedback_description()}
								</p>
							</div>
							<div className="grid gap-4 sm:grid-cols-2">
								{[
									m.operator_need_one(),
									m.operator_need_two(),
									m.operator_need_three(),
								].map((quote, index) => (
									<blockquote
										key={quote}
										className={`rounded-[1.5rem] border p-6 ${index === 0 ? 'border-[#ec6b2d]/25 bg-[#fff4ec] sm:col-span-2' : 'border-[#dfe3dd] bg-white'}`}
									>
										<MessageSquareQuote size={20} className="text-[#df6127]" />
										<p className="mt-4 text-lg font-bold leading-8">
											“{quote}”
										</p>
										<footer className="mt-5 text-xs font-black uppercase tracking-wider text-[#859087]">
											{m.common_operator_need()}
										</footer>
									</blockquote>
								))}
							</div>
						</div>
					</section>

					<section className="px-5 pb-24 sm:px-8 sm:pb-32">
						<div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.2rem] bg-[#ec6b2d] px-6 py-14 text-white sm:px-12 lg:px-16">
							<div className="absolute -right-16 -top-20 size-72 rounded-full border-[48px] border-white/10" />
							<div className="relative grid items-center gap-10 lg:grid-cols-[1fr_34rem]">
								<div>
									<p className="text-sm font-black uppercase tracking-[0.18em] text-orange-100">
										{m.founding_restaurants()}
									</p>
									<h2 className="mt-3 max-w-2xl font-display text-4xl font-bold leading-tight sm:text-5xl">
										{m.final_cta_title()}
									</h2>
									<p className="mt-4 max-w-xl leading-7 text-orange-50/85">
										{m.final_cta_description()}
									</p>
								</div>
								<div className="rounded-[1.5rem] bg-white p-3 text-[#17211b] shadow-2xl">
									<WaitlistForm compact />
								</div>
							</div>
						</div>
					</section>
				</main>
				<MarketingFooter />
			</div>
		</div>
	);
}
