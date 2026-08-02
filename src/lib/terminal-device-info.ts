export type TerminalClientMetadata = {
	timezone?: string;
	language?: string;
	screenWidth?: number;
	screenHeight?: number;
	pixelRatio?: number;
	touchPoints?: number;
};

export type TerminalDeviceInfo = {
	deviceType: 'desktop' | 'tablet' | 'mobile' | 'unknown';
	platform: string;
	platformVersion: string;
	browser: string;
	browserVersion: string;
	model: string;
	userAgent: string;
	clientMetadata: TerminalClientMetadata;
};

function match(userAgent: string, pattern: RegExp) {
	return userAgent.match(pattern)?.[1]?.replaceAll('_', '.') ?? '';
}

export function parseTerminalDeviceInfo(
	userAgent: string,
	clientMetadata: TerminalClientMetadata = {},
): TerminalDeviceInfo {
	const ua = userAgent.slice(0, 512);
	const isTablet =
		/iPad|Tablet|PlayBook/i.test(ua) ||
		(/Android/i.test(ua) && !/Mobile/i.test(ua));
	const isMobile = !isTablet && /Mobi|iPhone|iPod|Android/i.test(ua);
	const deviceType = !ua
		? 'unknown'
		: isTablet
			? 'tablet'
			: isMobile
				? 'mobile'
				: 'desktop';

	let platform = 'Unknown';
	let platformVersion = '';
	if (/Windows NT/i.test(ua)) {
		platform = 'Windows';
		platformVersion = match(ua, /Windows NT ([\d.]+)/i);
	} else if (/Android/i.test(ua)) {
		platform = 'Android';
		platformVersion = match(ua, /Android ([\d.]+)/i);
	} else if (/iPhone|iPad|iPod/i.test(ua)) {
		platform = 'iOS';
		platformVersion = match(ua, /(?:CPU (?:iPhone )?OS|iPhone OS) ([\d_]+)/i);
	} else if (/Macintosh|Mac OS X/i.test(ua)) {
		platform = 'macOS';
		platformVersion = match(ua, /Mac OS X ([\d_]+)/i);
	} else if (/CrOS/i.test(ua)) {
		platform = 'Chrome OS';
		platformVersion = match(ua, /CrOS [^ ]+ ([\d.]+)/i);
	} else if (/Linux/i.test(ua)) {
		platform = 'Linux';
	}

	let browser = 'Unknown';
	let browserVersion = '';
	const browserPatterns: Array<[string, RegExp]> = [
		['Samsung Internet', /SamsungBrowser\/([\d.]+)/i],
		['Edge', /EdgA?\/([\d.]+)/i],
		['Firefox', /Firefox\/([\d.]+)/i],
		['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/i],
		['Safari', /Version\/([\d.]+).*Safari/i],
	];
	for (const [candidate, pattern] of browserPatterns) {
		const version = match(ua, pattern);
		if (!version) continue;
		browser = candidate;
		browserVersion = version;
		break;
	}

	let model = '';
	if (/iPad/i.test(ua)) model = 'iPad';
	else if (/iPhone/i.test(ua)) model = 'iPhone';
	else if (/Android/i.test(ua))
		model = (
			ua.match(/Android [^;]+;\s*([^;)]+?)(?:\s+Build\/[^;)]+)?[;)]/i)?.[1] ??
			''
		).trim();

	return {
		deviceType,
		platform,
		platformVersion,
		browser,
		browserVersion,
		model,
		userAgent: ua,
		clientMetadata,
	};
}

export function browserTerminalClientMetadata(): TerminalClientMetadata {
	if (typeof window === 'undefined' || typeof navigator === 'undefined')
		return {};
	return {
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		language: navigator.language,
		screenWidth: window.screen.width,
		screenHeight: window.screen.height,
		pixelRatio: window.devicePixelRatio,
		touchPoints: navigator.maxTouchPoints,
	};
}

export function nextTerminalCode(codes: readonly string[]) {
	const highest = codes.reduce((maximum, code) => {
		const match = /^T(\d+)$/i.exec(code.trim());
		if (!match) return maximum;
		return Math.max(maximum, Number.parseInt(match[1], 10));
	}, 0);
	return `T${highest + 1}`;
}
