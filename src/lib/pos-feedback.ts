export type PosFeedbackKind =
	| 'tap'
	| 'success'
	| 'kitchen'
	| 'payment'
	| 'error';

let audioContext: AudioContext | null = null;
let audioUnlockInstalled = false;

function audioContextForFeedback() {
	if (typeof window === 'undefined') return null;
	const AudioContextClass =
		window.AudioContext ??
		(window as typeof window & { webkitAudioContext?: typeof AudioContext })
			.webkitAudioContext;
	if (!AudioContextClass) return null;
	audioContext ??= new AudioContextClass();
	return audioContext;
}

/**
 * Browsers suspend Web Audio until the first trusted interaction. Keeping one
 * context alive makes later polling-driven order alerts audible without
 * creating and closing a context for every sound.
 */
export function initializePosAudio() {
	if (typeof window === 'undefined' || audioUnlockInstalled) return;
	audioUnlockInstalled = true;
	const unlock = () => {
		const context = audioContextForFeedback();
		if (context?.state === 'suspended') void context.resume();
		window.removeEventListener('pointerdown', unlock);
		window.removeEventListener('keydown', unlock);
	};
	window.addEventListener('pointerdown', unlock, { passive: true });
	window.addEventListener('keydown', unlock);
}

export function playPosFeedback(kind: PosFeedbackKind, enabled = true) {
	if (!enabled || typeof window === 'undefined') return;
	try {
		initializePosAudio();
		const context = audioContextForFeedback();
		if (!context) return;
		if (context.state === 'suspended') void context.resume();
		const sequences: Record<
			PosFeedbackKind,
			Array<{
				frequency: number;
				start: number;
				duration: number;
				gain: number;
			}>
		> = {
			tap: [{ frequency: 520, start: 0, duration: 0.035, gain: 0.025 }],
			success: [
				{ frequency: 620, start: 0, duration: 0.08, gain: 0.045 },
				{ frequency: 820, start: 0.09, duration: 0.11, gain: 0.045 },
			],
			kitchen: [
				{ frequency: 440, start: 0, duration: 0.08, gain: 0.05 },
				{ frequency: 660, start: 0.1, duration: 0.12, gain: 0.05 },
			],
			payment: [
				{ frequency: 740, start: 0, duration: 0.07, gain: 0.055 },
				{ frequency: 940, start: 0.08, duration: 0.08, gain: 0.055 },
				{ frequency: 1180, start: 0.17, duration: 0.16, gain: 0.05 },
			],
			error: [
				{ frequency: 180, start: 0, duration: 0.12, gain: 0.045 },
				{ frequency: 145, start: 0.13, duration: 0.16, gain: 0.04 },
			],
		};
		for (const note of sequences[kind]) {
			const oscillator = context.createOscillator();
			const gain = context.createGain();
			oscillator.type = kind === 'payment' ? 'sine' : 'triangle';
			oscillator.frequency.value = note.frequency;
			gain.gain.setValueAtTime(0.0001, context.currentTime + note.start);
			gain.gain.exponentialRampToValueAtTime(
				note.gain,
				context.currentTime + note.start + 0.01,
			);
			gain.gain.exponentialRampToValueAtTime(
				0.0001,
				context.currentTime + note.start + note.duration,
			);
			oscillator.connect(gain);
			gain.connect(context.destination);
			oscillator.start(context.currentTime + note.start);
			oscillator.stop(context.currentTime + note.start + note.duration);
		}
		if ('vibrate' in navigator)
			navigator.vibrate(kind === 'payment' ? [20, 35, 25] : 15);
	} catch {
		// Sound feedback must never interrupt checkout.
	}
}
