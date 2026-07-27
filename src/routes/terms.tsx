import { createFileRoute } from '@tanstack/react-router';
import {
	LegalPage,
	LegalSection,
} from '#/components/marketing/marketing-shell';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/terms')({
	head: () => ({
		meta: [
			{ title: m.terms_meta_title() },
			{ name: 'description', content: m.terms_intro() },
			{ name: 'robots', content: 'index, follow' },
		],
	}),
	component: TermsPage,
});

function TermsPage() {
	return (
		<LegalPage
			eyebrow={m.last_updated()}
			title={m.terms()}
			intro={m.terms_intro()}
		>
			<LegalSection title={m.terms_access_title()}>
				<p>{m.terms_access_body()}</p>
			</LegalSection>
			<LegalSection title={m.terms_account_title()}>
				<p>{m.terms_account_body()}</p>
			</LegalSection>
			<LegalSection title={m.terms_use_title()}>
				<p>{m.terms_use_body()}</p>
			</LegalSection>
			<LegalSection title={m.terms_service_title()}>
				<p>{m.terms_service_body()}</p>
			</LegalSection>
			<LegalSection title={m.terms_liability_title()}>
				<p>{m.terms_liability_body()}</p>
			</LegalSection>
			<LegalSection title={m.terms_end_title()}>
				<p>{m.terms_end_body()}</p>
			</LegalSection>
		</LegalPage>
	);
}
