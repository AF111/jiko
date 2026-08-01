import { createFileRoute } from '@tanstack/react-router';

import {
	MarketingFooter,
	MarketingHeader,
} from '#/components/marketing/marketing-shell';

export const Route = createFileRoute('/static-blog')({
	head: () => ({
		meta: [
			{
				title:
					'Why Somali Restaurants Need a Specialized POS System — Jiko Blog',
			},
			{
				name: 'description',
				content:
					'A deep dive into why generic POS systems fail in East Africa, and why Jiko is the ultimate operating system for modern restaurants in Somalia.',
			},
			{ name: 'robots', content: 'index, follow' },
		],
	}),
	component: BlogsPage,
});

function BlogsPage() {
	return (
		<div className="flex min-h-screen flex-col overflow-hidden bg-canvas text-foreground">
			<MarketingHeader />

			<main className="flex-1">
				<article className="mx-auto max-w-3xl px-5 py-20 sm:px-8 sm:py-28">
					<div className="flex items-center gap-x-4 text-xs mb-8">
						<time dateTime="2026-07-29" className="text-muted font-semibold">
							July 29, 2026
						</time>
						<span className="rounded-full bg-surface-muted px-3 py-1.5 font-medium text-primary">
							Market Analysis
						</span>
					</div>

					<h1 className="font-display text-4xl font-bold tracking-tight sm:text-6xl mb-6">
						Why Somali Restaurants Need a Specialized POS System
					</h1>

					<div className="flex items-center gap-4 mb-12">
						<div className="h-10 w-10 rounded-full bg-gradient-to-tr from-primary to-secondary flex items-center justify-center text-white font-bold">
							JR
						</div>
						<div>
							<p className="text-sm font-bold text-foreground">
								Jiko Research Team
							</p>
							<p className="text-xs text-muted">8 min read</p>
						</div>
					</div>

					<div className="prose prose-lg dark:prose-invert prose-headings:font-display prose-headings:font-bold prose-a:text-primary hover:prose-a:text-brand max-w-none text-muted leading-relaxed">
						<p className="text-xl leading-8 text-foreground font-medium">
							For years, restaurant owners in Mogadishu and across East Africa
							have faced an impossible choice: use an expensive, bloated
							international ERP that wasn't built for their economy, or rely on
							locally developed software that struggles with modern features
							like true offline syncing, advanced kitchen routing, and rapid
							checkout speeds.
						</p>

						<p>
							Today, the standard for restaurant technology has shifted. Jiko
							isn't just a Point of Sale (POS)—it's a complete operating system
							designed from the ground up for the unique realities of the Somali
							hospitality market. Let's break down why legacy systems and
							international giants are falling short, and why Jiko is taking
							over.
						</p>

						<h2 className="text-2xl mt-12 mb-6 text-foreground">
							1. High Volume & The EVC Plus Speed Trap
						</h2>
						<p>
							Dining culture in Somalia is uniquely fast-paced, especially
							around coffee and tea service. When a rush hits, cashiers are
							processing dozens of micro-transactions per minute.
						</p>
						<p>
							In most local cafes, the bottleneck isn't preparing the food—it's
							payment verification. Customers pay via EVC Plus or eDahab, and
							the cashier has to pull out a secondary mobile phone, scroll
							through SMS messages, and manually verify the amount and sender
							before clearing the order. This creates massive lines and
							introduces human error.
						</p>
						<p>
							<strong>Jiko was built for this exact reality.</strong> It
							seamlessly integrates mobile money workflows directly into the
							checkout process, turning a 30-second manual verification into a
							3-second tap. We didn't just add a "mobile money" button; we
							optimized the entire UX for the high-volume reality of Somali
							commerce.
						</p>

						<h2 className="text-2xl mt-12 mb-6 text-foreground">
							2. The Offline-First Imperative
						</h2>
						<p>
							Consider a busy Friday night at a multi-branch cafe in Hodan. The
							internet drops. What happens next?
						</p>
						<p>
							If you're using a purely cloud-based system like{' '}
							<strong>Loyverse</strong>, or basic local web apps like{' '}
							<strong>eDurdur</strong> or <strong>SameSoftware</strong>,
							operations grind to a halt. Cashiers can't open new tickets,
							kitchen screens freeze, and you lose revenue while frustrating
							customers.
						</p>
						<p>
							<strong>Jiko features a true Offline-First architecture.</strong>{' '}
							If the connection drops, you won't even notice. Orders process
							instantly, kitchen tickets print locally, and the system securely
							queues all transaction data. When the connection is restored, Jiko
							silently syncs the data back to the cloud. You get the robust
							analytics of a cloud SaaS with the unbreakable reliability of a
							localized desktop app.
						</p>

						<h2 className="text-2xl mt-12 mb-6 text-foreground">
							3. Native Language and Localization
						</h2>
						<p>
							One of the most persistent complaints about international software
							like <strong>Odoo</strong> is the language barrier. Your
							management team might prefer reading reports in English, but your
							kitchen staff and cashiers might work much faster in Somali.
						</p>
						<p>
							Jiko features a <strong>native Somali-First UI</strong>. With a
							single toggle, the entire POS, Kitchen Display System (KDS), and
							dashboard instantly translates.
						</p>
						<p>
							Beyond just the app interface,{' '}
							<strong>
								Jiko optionally offers dual-translated item names and
								descriptions.
							</strong>{' '}
							A complex latte or specific local dish can display in English for
							expat management on the backend, while printing in localized
							Somali on the kitchen ticket for the chefs. This drastically
							reduces training time and minimizes costly order errors. You
							simply won't find this level of deep localization in global tools.
						</p>

						<h2 className="text-2xl mt-12 mb-6 text-foreground">
							4. Coming Soon: Deep Delivery Integration
						</h2>
						<p>
							The food delivery market in Mogadishu is booming. But managing
							incoming orders from platforms like <strong>Rikaab</strong> and{' '}
							<strong>Geeye</strong> usually means a manager has to stare at
							multiple different tablets, manually punching those orders into
							the POS so the kitchen can start cooking.
						</p>
						<p>
							We are thrilled to announce that{' '}
							<strong>
								deep integration with local delivery apps like Rikaab and Geeye
								is coming soon to Jiko.
							</strong>{' '}
							Soon, third-party delivery orders will flow directly into your
							Jiko POS and instantly route to your Kitchen Display System,
							exactly like a dine-in order. No more double-entry, no more missed
							delivery tickets.
						</p>

						<h2 className="text-2xl mt-12 mb-6 text-foreground">The Verdict</h2>
						<p>
							Local solutions like eDurdur and SameSoftware have paved the way,
							but modern restaurants require modern tools. They need Smart
							Kitchen Displays (KDS) that route grill items separately from
							drinks. They need automated Customer TV displays. They need
							integrated loyalty programs that keep guests coming back.
						</p>
						<p>
							<strong>
								Jiko combines the robust, offline reliability of local desktop
								software with the beautiful design and advanced cloud features
								of Silicon Valley tech.
							</strong>{' '}
							It is the definitive operating system for the next generation of
							East African hospitality.
						</p>

						<hr className="my-12 border-ui-border" />

						<div className="bg-surface-muted rounded-ui p-8 text-center border border-ui-border">
							<h3 className="text-xl font-bold text-foreground mb-4">
								Ready to upgrade your restaurant?
							</h3>
							<p className="mb-6">
								Join our exclusive early access waitlist and see Jiko in action.
							</p>
							<a
								href="/new"
								className="inline-flex h-12 items-center justify-center rounded-ui bg-secondary px-6 text-sm font-black text-white transition hover:-translate-y-0.5 hover:bg-brand-dark"
							>
								Explore Features & Join Waitlist
							</a>
						</div>
					</div>
				</article>
			</main>

			<MarketingFooter />
		</div>
	);
}
