import { useForm } from '@tanstack/react-form';
import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import {
	ArrowRight,
	BadgeCheck,
	Loader2,
	Mail,
	ShieldCheck,
	Sparkles,
} from 'lucide-react';
import { useId, useState } from 'react';
import {
	MarketingFooter,
	MarketingHeader,
} from '#/components/marketing/marketing-shell';
import { submitFormAndFocusFirstError } from '#/components/admin/app-form';
import {
	getWaitlistSocialProof,
	joinWaitlist,
} from '#/data/waitlist.functions';
import { designPalette } from '#/lib/design-tokens';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

export const Route = createFileRoute('/')({
	loader: () => getWaitlistSocialProof(),
	head: () => ({
		meta: [
			{ title: m.waitlist_meta_title() },
			{ name: 'description', content: m.waitlist_meta_description() },
			{
				name: 'keywords',
				content:
					'Somali restaurant software, restaurant management Somalia, digital menu, restaurant inventory, restaurant automation',
			},
			{ name: 'robots', content: 'index, follow' },
			{ property: 'og:type', content: 'website' },
			{ property: 'og:site_name', content: 'Jiko' },
			{ property: 'og:title', content: m.waitlist_meta_title() },
			{ property: 'og:description', content: m.waitlist_meta_description() },
			{ name: 'twitter:card', content: 'summary_large_image' },
			{ name: 'twitter:title', content: m.waitlist_meta_title() },
			{ name: 'twitter:description', content: m.waitlist_meta_description() },
		],
	}),
	component: SimpleWaitlistPage,
});

type WaitlistProof = Awaited<ReturnType<typeof getWaitlistSocialProof>>;

function relativeJoinTime(value: string) {
	const elapsedSeconds = Math.max(
		0,
		Math.floor((Date.now() - new Date(value).getTime()) / 1000),
	);
	const formatter = new Intl.RelativeTimeFormat(getLocale(), {
		numeric: 'auto',
	});
	if (elapsedSeconds < 60) return formatter.format(-elapsedSeconds, 'second');
	const minutes = Math.floor(elapsedSeconds / 60);
	if (minutes < 60) return formatter.format(-minutes, 'minute');
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return formatter.format(-hours, 'hour');
	return formatter.format(-Math.floor(hours / 24), 'day');
}

function diceBearAvatar(seed: string) {
	const query = new URLSearchParams({
		seed,
		backgroundType: 'gradientLinear',
		backgroundColor: [
			designPalette.light.primary,
			designPalette.light.secondary,
			designPalette.light.success,
			designPalette.light.info,
			designPalette.light.tint,
		]
			.map((color) => color.slice(1))
			.join(','),
		fontFamily: 'Arial',
		fontSize: '38',
		fontWeight: '700',
	});
	return `https://api.dicebear.com/9.x/initials/svg?${query.toString()}`;
}

function SocialProof({ proof }: { proof: WaitlistProof }) {
	const featured = proof.latest[0];
	return (
		<div className="rounded-ui border border-ui-border bg-surface/90 p-4 shadow-lg shadow-secondary/5 backdrop-blur">
			<div className="flex items-center justify-between gap-4">
				<div className="flex -space-x-2">
					{proof.latest.map((person) => (
						<img
							key={person.key}
							src={diceBearAvatar(person.avatarSeed)}
							alt={person.initials}
							referrerPolicy="no-referrer"
							className="size-10 rounded-full border-2 border-surface bg-surface-muted object-cover shadow-sm"
						/>
					))}
					{proof.latest.length === 0 && (
						<span className="grid size-10 place-items-center rounded-full border-2 border-surface bg-danger-tint text-sm font-black text-primary shadow-sm">
							+
						</span>
					)}
					{proof.count > proof.latest.length && (
						<span className="grid size-10 place-items-center rounded-full border-2 border-surface bg-secondary text-[11px] font-black text-white shadow-sm">
							+{proof.count - proof.latest.length}
						</span>
					)}
				</div>
				<div className="min-w-0 flex-1">
					<p className="text-xs font-black uppercase tracking-[0.13em] text-primary">
						{m.live_waitlist()}
					</p>
					<p className="mt-1 text-sm font-bold text-foreground">
						{proof.count === 0
							? m.be_first_waiting()
							: proof.count === 1
								? m.one_team_waiting()
								: m.many_teams_waiting({ count: proof.count })}
					</p>
				</div>
				<span className="relative flex size-2.5 shrink-0">
					<span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-50" />
					<span className="relative inline-flex size-2.5 rounded-full bg-success" />
				</span>
			</div>
			{featured && (
				<div className="mt-4 flex items-center gap-3 border-t border-ui-border pt-3">
					<img
						src={diceBearAvatar(featured.avatarSeed)}
						alt=""
						referrerPolicy="no-referrer"
						className="size-8 rounded-full bg-surface-muted"
					/>
					<p className="min-w-0 flex-1 truncate text-sm text-muted">
						<span className="font-black text-foreground">
							{featured.initials}
						</span>{' '}
						{m.joined_waitlist()}
					</p>
					<time
						dateTime={featured.joinedAt}
						className="shrink-0 text-xs font-semibold text-muted"
					>
						{relativeJoinTime(featured.joinedAt)}
					</time>
				</div>
			)}
		</div>
	);
}

function SimpleWaitlistPage() {
	const initialProof = Route.useLoaderData();
	const submitWaitlist = useServerFn(joinWaitlist);
	const emailId = useId();
	const [proof, setProof] = useState(initialProof);
	const [result, setResult] = useState<'idle' | 'success' | 'error'>('idle');
	const form = useForm({
		defaultValues: { email: '' },
		onSubmit: async ({ value }) => {
			setResult('idle');
			try {
				const response = await submitWaitlist({ data: { email: value.email } });
				setProof(response.proof);
				setResult('success');
				form.reset();
			} catch {
				setResult('error');
			}
		},
	});

	return (
		<div className="flex min-h-screen flex-col overflow-hidden bg-canvas text-foreground">
			<div className="relative flex flex-1 flex-col">
				<div className="marketing-aurora pointer-events-none absolute inset-0" />
				<MarketingHeader />
				<main className="relative mx-auto flex w-full max-w-5xl flex-1 items-center px-5 py-16 sm:px-8 sm:py-24">
					<div className="mx-auto w-full max-w-3xl text-center">
						<div className="inline-flex items-center gap-2 rounded-ui border border-primary/30 bg-danger-tint px-3 py-1.5 text-xs font-black uppercase tracking-[0.12em] text-primary">
							<Sparkles size={13} />
							{m.simple_waitlist_eyebrow()}
						</div>
						<h1 className="mt-7 font-display text-5xl font-bold leading-[0.98] tracking-[-0.04em] sm:text-7xl lg:text-[5.2rem]">
							{m.simple_waitlist_title()}
						</h1>
						<p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-muted sm:text-xl">
							{m.simple_waitlist_description()}
						</p>

						<div className="mx-auto mt-9 max-w-2xl">
							{result === 'success' ? (
								<output className="flex items-center justify-center gap-3 rounded-ui border border-success/40 bg-success-tint p-4 text-foreground">
									<BadgeCheck size={20} />
									<span className="font-black">{m.waitlist_success()}</span>
								</output>
							) : (
								<form
									onSubmit={(event) => {
										void submitFormAndFocusFirstError(event, form.handleSubmit);
									}}
									className="relative rounded-ui border border-ui-border bg-surface p-2 text-left shadow-xl shadow-secondary/10 sm:flex"
								>
									<form.Field
										name="email"
										validators={{
											onChange: ({ value }) =>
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
														className="absolute left-4 top-1/2 -translate-y-1/2 text-muted"
													/>
													<input
														id={emailId}
														name={field.name}
														type="email"
														autoComplete="email"
														required
														value={field.state.value}
														onBlur={field.handleBlur}
														onChange={(event) =>
															field.handleChange(event.target.value)
														}
														placeholder={m.email_placeholder()}
														aria-invalid={field.state.meta.errors.length > 0}
														aria-describedby={`${emailId}-feedback`}
														className="h-12 w-full rounded-ui bg-surface pl-11 pr-4 text-sm font-medium outline-none placeholder:text-muted focus:ring-2 focus:ring-info/40 aria-invalid:ring-2 aria-invalid:ring-primary"
													/>
												</div>
												<p
													id={`${emailId}-feedback`}
													className="ui-field-feedback px-2 absolute -bottom-6 left-0"
													data-error={Boolean(field.state.meta.errors[0])}
												>
													{field.state.meta.errors[0]
														? String(field.state.meta.errors[0])
														: '\u00A0'}
												</p>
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
												className="inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-ui bg-secondary px-5 text-sm font-black text-white shadow-lg shadow-secondary/20 transition hover:-translate-y-0.5 hover:bg-brand-dark disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
											>
												{isSubmitting ? (
													<Loader2 size={16} className="animate-spin" />
												) : (
													<ArrowRight size={16} />
												)}
												{isSubmitting ? m.please_wait() : m.join_waitlist()}
											</button>
										)}
									</form.Subscribe>
								</form>
							)}
							<div className="pt-6" />
							{result === 'error' && (
								<p
									className="mt-2 text-sm font-semibold text-primary"
									role="alert"
								>
									{m.waitlist_error()}
								</p>
							)}
							<p className="mt-3 text-xs leading-5 text-muted">
								<ShieldCheck size={13} className="mr-1 inline" />
								{m.waitlist_privacy()}
							</p>
						</div>

						<div className="mx-auto mt-8 max-w-xl text-left">
							<SocialProof proof={proof} />
						</div>
					</div>
				</main>
			</div>
			<MarketingFooter />
		</div>
	);
}
