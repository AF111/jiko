import type { TurnstileInstance } from '@marsidev/react-turnstile';
import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import {
	BadgeCheck,
	LoaderCircle,
	Mail,
	MessageSquareText,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import {
	MarketingFooter,
	MarketingHeader,
} from '#/components/marketing/marketing-shell';
import { HumanVerification } from '#/components/system/human-verification';
import { submitContactForm } from '#/data/contact.functions';
import { getTurnstileConfig } from '#/data/turnstile.functions';
import { errorMessage } from '#/lib/errors';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/contact')({
	loader: () => getTurnstileConfig(),
	head: () => ({
		meta: [
			{ title: m.contact_meta_title() },
			{ name: 'description', content: m.contact_meta_description() },
			{ name: 'robots', content: 'index, follow' },
		],
	}),
	component: ContactPage,
});

function ContactPage() {
	const { siteKey } = Route.useLoaderData();
	const sendContact = useServerFn(submitContactForm);
	const turnstile = useRef<TurnstileInstance>(null);
	const [turnstileToken, setTurnstileToken] = useState('');
	const [submitError, setSubmitError] = useState('');
	const [sent, setSent] = useState(false);
	const form = useAppForm({
		defaultValues: {
			name: '',
			email: '',
			subject: '',
			message: '',
			website: '',
		},
		onSubmit: async ({ value }) => {
			setSubmitError('');
			if (!turnstileToken) {
				setSubmitError(m.human_verification_required());
				return;
			}
			try {
				await sendContact({
					data: {
						...value,
						turnstileToken,
					},
				});
				setSent(true);
				form.reset();
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.contact_error()));
			} finally {
				setTurnstileToken('');
				turnstile.current?.reset();
			}
		},
	});

	return (
		<div className="min-h-screen bg-canvas text-foreground">
			<MarketingHeader />
			<main className="mx-auto grid max-w-6xl gap-10 px-5 pb-24 pt-12 sm:px-8 sm:pt-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start">
				<section className="lg:sticky lg:top-12">
					<span className="inline-flex items-center gap-2 rounded-ui border border-primary/30 bg-danger-tint px-3 py-1.5 text-xs font-black uppercase tracking-wider text-primary">
						<MessageSquareText size={14} />
						{m.contact_eyebrow()}
					</span>
					<h1 className="mt-6 font-display text-5xl font-bold tracking-tight sm:text-6xl">
						{m.contact_title()}
					</h1>
					<p className="mt-5 max-w-xl text-lg leading-8 text-muted">
						{m.contact_intro()}
					</p>
					<a
						href="mailto:contact@jiko.so"
						className="mt-8 inline-flex items-center gap-2 font-bold text-secondary hover:text-brand"
					>
						<Mail size={17} /> contact@jiko.so
					</a>
				</section>

				<section className="rounded-ui border border-ui-border bg-surface p-5 shadow-xl shadow-secondary/5 sm:p-8">
					{sent ? (
						<div className="grid min-h-96 place-items-center text-center">
							<div>
								<span className="mx-auto grid size-14 place-items-center rounded-ui bg-success-tint text-success">
									<BadgeCheck size={28} />
								</span>
								<h2 className="mt-5 text-2xl font-black">
									{m.contact_success_title()}
								</h2>
								<p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
									{m.contact_success()}
								</p>
								<button
									type="button"
									onClick={() => setSent(false)}
									className="ui-button ui-button--secondary mt-6"
								>
									{m.send_another_message()}
								</button>
							</div>
						</div>
					) : (
						<form
							noValidate
							onSubmit={(event) =>
								void submitFormAndFocusFirstError(event, form.handleSubmit)
							}
							className="space-y-2"
						>
							<div className="grid gap-x-4 sm:grid-cols-2">
								<form.AppField
									name="name"
									validators={{
										onChange: ({ value }) =>
											value.trim().length >= 2
												? undefined
												: m.contact_name_required(),
									}}
									children={(field) => (
										<field.TextField
											label={m.contact_name()}
											placeholder={m.contact_name_placeholder()}
											autoComplete="name"
											maxLength={100}
										/>
									)}
								/>
								<form.AppField
									name="email"
									validators={{
										onChange: ({ value }) =>
											/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
												? undefined
												: m.valid_email_required(),
									}}
									children={(field) => (
										<field.TextField
											label={m.email_address()}
											type="email"
											placeholder={m.email_placeholder()}
											autoComplete="email"
											maxLength={254}
										/>
									)}
								/>
							</div>
							<form.AppField
								name="subject"
								validators={{
									onChange: ({ value }) =>
										value.trim().length >= 3
											? undefined
											: m.contact_subject_required(),
								}}
								children={(field) => (
									<field.TextField
										label={m.contact_subject()}
										placeholder={m.contact_subject_placeholder()}
										maxLength={120}
									/>
								)}
							/>
							<form.AppField
								name="message"
								validators={{
									onChange: ({ value }) =>
										value.trim().length >= 10
											? undefined
											: m.contact_message_required(),
								}}
								children={(field) => (
									<field.TextAreaField
										label={m.contact_message()}
										placeholder={m.contact_message_placeholder()}
										maxLength={5_000}
									/>
								)}
							/>
							<form.Field name="website">
								{(field) => (
									<label className="sr-only" aria-hidden="true">
										{m.website()}
										<input
											name={field.name}
											value={field.state.value}
											onChange={(event) =>
												field.handleChange(event.target.value)
											}
											tabIndex={-1}
											autoComplete="off"
										/>
									</label>
								)}
							</form.Field>
							<HumanVerification
								ref={turnstile}
								siteKey={siteKey}
								action="contact"
								onTokenChange={setTurnstileToken}
								onError={() => setSubmitError(m.human_verification_failed())}
							/>
							<div className="min-h-12">
								{submitError ? (
									<p
										role="alert"
										className="rounded-ui border border-primary/30 bg-danger-tint p-3 text-sm font-semibold text-primary"
									>
										{submitError}
									</p>
								) : null}
							</div>
							<form.Subscribe
								selector={(state) => [state.canSubmit, state.isSubmitting]}
							>
								{([canSubmit, isSubmitting]) => (
									<button
										type="submit"
										disabled={!canSubmit || isSubmitting || !turnstileToken}
										className="ui-button ui-button--primary h-12 w-full"
									>
										{isSubmitting ? (
											<LoaderCircle className="animate-spin" size={17} />
										) : (
											<Mail size={17} />
										)}
										{isSubmitting ? m.sending_message() : m.send_message()}
									</button>
								)}
							</form.Subscribe>
						</form>
					)}
				</section>
			</main>
			<MarketingFooter />
		</div>
	);
}
