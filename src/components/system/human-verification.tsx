import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { forwardRef } from 'react';
import { m } from '#/paraglide/messages';

export const HumanVerification = forwardRef<
	TurnstileInstance,
	{
		siteKey: string;
		action: 'login_otp' | 'contact';
		onTokenChange: (token: string) => void;
		onError: () => void;
	}
>(function HumanVerification({ siteKey, action, onTokenChange, onError }, ref) {
	const failVerification = () => {
		onTokenChange('');
		onError();
	};
	return (
		<div>
			<span className="sr-only">{m.human_verification()}</span>
			<Turnstile
				ref={ref}
				siteKey={siteKey}
				onSuccess={onTokenChange}
				onExpire={() => onTokenChange('')}
				onError={failVerification}
				onUnsupported={failVerification}
				onTimeout={failVerification}
				options={{
					action,
					appearance: 'always',
					refreshExpired: 'auto',
					refreshTimeout: 'auto',
					size: 'flexible',
					theme: 'auto',
				}}
				scriptOptions={{ onError: failVerification }}
				className="w-full"
			/>
		</div>
	);
});
