import { createFileRoute } from '@tanstack/react-router';
import {
	LegalPage,
	LegalSection,
} from '#/components/marketing/marketing-shell';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/privacy')({
	head: () => ({
		meta: [
			{ title: m.privacy_meta_title() },
			{ name: 'description', content: m.privacy_intro() },
			{ name: 'robots', content: 'index, follow' },
		],
	}),
	component: PrivacyPage,
});

function PrivacyPage() {
	return (
		<LegalPage
			eyebrow={m.last_updated()}
			title={m.privacy()}
			intro={m.privacy_intro()}
		>
			<LegalSection title={m.privacy_collect_title()}>
				<p>{m.privacy_collect_body()}</p>
			</LegalSection>
			<LegalSection title={m.privacy_technical_title()}>
				<p>{m.privacy_technical_body()}</p>
			</LegalSection>
			<LegalSection title={m.privacy_use_title()}>
				<p>{m.privacy_use_body()}</p>
			</LegalSection>
			<LegalSection title={m.privacy_share_title()}>
				<p>{m.privacy_share_body()}</p>
			</LegalSection>
			<LegalSection title={m.privacy_retention_title()}>
				<p>{m.privacy_retention_body()}</p>
			</LegalSection>
			<LegalSection title={m.privacy_security_title()}>
				<p>{m.privacy_security_body()}</p>
			</LegalSection>
		</LegalPage>
	);
}
