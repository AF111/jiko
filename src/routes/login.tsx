import type { TurnstileInstance } from '@marsidev/react-turnstile';
import {
	createFileRoute,
	Link,
	redirect,
	useNavigate,
	useRouter,
} from '@tanstack/react-router';
import { ArrowLeft, LoaderCircle, Mail, UtensilsCrossed } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { authClient } from '#/auth/auth-client';
import ParaglideLocaleSwitcher from '#/components/locale-switcher';
import { HumanVerification } from '#/components/system/human-verification';
import { getSessionUser } from '#/data/restaurants.functions';
import { getTurnstileConfig } from '#/data/turnstile.functions';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/login')({
	beforeLoad: async () => {
		if (__APP_ENV__ === 'production') {
			throw redirect({ to: '/' });
		}
		const sessionUser = await getSessionUser();
		if (sessionUser) {
			throw redirect({
				to: sessionUser.posLocked ? '/pos' : '/select-branch',
			});
		}
	},
	loader: () => getTurnstileConfig(),
	pendingMs: 0,
	pendingMinMs: 200,
	pendingComponent: LoginLoading,
	component: LoginPage,
});

function LoginLoading() {
	return (
		<main className="grid min-h-screen place-items-center bg-canvas px-5">
			<div className="text-center text-brand">
				<LoaderCircle className="mx-auto animate-spin" size={30} />
				<p className="mt-3 text-sm font-bold text-muted">
					{m.loading_workspace()}
				</p>
			</div>
		</main>
	);
}

function LoginPage() {
	const { siteKey } = Route.useLoaderData();
	const navigate = useNavigate();
	const router = useRouter();
	const turnstile = useRef<TurnstileInstance>(null);
	const [email, setEmail] = useState('');
	const [code, setCode] = useState('');
	const [turnstileToken, setTurnstileToken] = useState('');
	const [step, setStep] = useState<'email' | 'code'>('email');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError('');

		try {
			if (step === 'email') {
				if (!turnstileToken) {
					setError(m.human_verification_required());
					return;
				}
				const normalizedEmail = email.trim().toLowerCase();
				const result = await authClient.emailOtp.sendVerificationOtp({
					email: normalizedEmail,
					type: 'sign-in',
					fetchOptions: {
						headers: {
							'x-captcha-response': turnstileToken,
						},
					},
				});
				if (result.error) {
					setError(result.error.message ?? m.unable_send_code());
					setTurnstileToken('');
					turnstile.current?.reset();
					return;
				}
				setEmail(normalizedEmail);
				setStep('code');
				return;
			}

			const result = await authClient.signIn.emailOtp({
				email,
				otp: code,
			});
			if (result.error) {
				setError(result.error.message ?? m.invalid_code());
				return;
			}

			await router.invalidate({ sync: true });
			await navigate({ to: '/select-branch', replace: true });
		} catch (cause) {
			if (step === 'email') {
				setTurnstileToken('');
				turnstile.current?.reset();
			}
			setError(
				cause instanceof Error
					? cause.message
					: step === 'email'
						? m.unable_send_code()
						: m.invalid_code(),
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<main className="grid min-h-screen place-items-center bg-canvas px-5 py-12 text-foreground">
			<div className="w-full max-w-md">
				<div className="mb-8 flex items-center justify-between">
					<Link
						to="/"
						className="inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-foreground"
					>
						<ArrowLeft size={16} /> {m.back_home()}
					</Link>
					<ParaglideLocaleSwitcher />
				</div>
				<div className="rounded-ui border border-ui-border bg-surface p-8 shadow-xl shadow-black/5 dark:shadow-black/20">
					<div className="grid size-12 place-items-center rounded-ui bg-brand text-white">
						<UtensilsCrossed size={22} />
					</div>
					<h1 className="mt-7 font-display text-3xl font-bold">
						{step === 'email' ? m.welcome_jiko() : m.check_inbox()}
					</h1>
					<p className="mt-2 text-sm leading-6 text-muted">
						{step === 'email' ? m.login_intro() : m.code_sent({ email })}
					</p>
					<form onSubmit={submit} className="mt-7 space-y-4">
						{step === 'email' ? (
							<>
								<label className="block">
									<span className="mb-2 block text-sm font-semibold">
										{m.email_address()}
									</span>
									<div className="relative">
										<Mail
											className="absolute left-3.5 top-3.5 text-muted"
											size={18}
										/>
										<input
											type="email"
											required
											autoFocus
											disabled={busy}
											autoComplete="email"
											value={email}
											onChange={(event) => setEmail(event.target.value)}
											placeholder="you@restaurant.com"
											aria-invalid={Boolean(error)}
											aria-describedby="login-error"
											className="ui-control h-12 pl-11"
										/>
									</div>
								</label>
								<HumanVerification
									ref={turnstile}
									siteKey={siteKey}
									action="login_otp"
									onTokenChange={setTurnstileToken}
									onError={() => setError(m.human_verification_failed())}
								/>
							</>
						) : (
							<label className="block">
								<span className="mb-2 block text-sm font-semibold">
									{m.login_code()}
								</span>
								<input
									inputMode="numeric"
									required
									autoFocus
									disabled={busy}
									autoComplete="one-time-code"
									minLength={6}
									maxLength={6}
									value={code}
									onChange={(event) =>
										setCode(event.target.value.replace(/\D/g, ''))
									}
									placeholder="000000"
									aria-invalid={Boolean(error)}
									aria-describedby="login-error"
									className="ui-control h-14 text-center text-2xl font-bold tracking-[.5em]"
								/>
							</label>
						)}
						<div className="min-h-12">
							{error && (
								<p
									id="login-error"
									role="alert"
									className="rounded-ui border border-primary/25 bg-danger-tint p-3 text-sm font-medium text-primary"
								>
									{error}
								</p>
							)}
						</div>
						<button
							type="submit"
							disabled={
								busy ||
								!email.trim() ||
								(step === 'email' && !turnstileToken) ||
								(step === 'code' && code.length !== 6)
							}
							className="ui-button ui-button--primary h-12 w-full"
						>
							{busy && <LoaderCircle className="animate-spin" size={17} />}
							{busy
								? m.please_wait()
								: step === 'email'
									? m.email_me_code()
									: m.sign_in()}
						</button>
						{step === 'code' && (
							<button
								type="button"
								disabled={busy}
								onClick={() => {
									setCode('');
									setError('');
									setTurnstileToken('');
									setStep('email');
								}}
								className="ui-button ui-button--ghost w-full text-muted"
							>
								{m.different_email()}
							</button>
						)}
					</form>
				</div>
			</div>
		</main>
	);
}
