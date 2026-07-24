function tone(frequency: number, duration = 0.07) {
	if (typeof window === "undefined") return;
	const AudioContextClass = window.AudioContext;
	const context = new AudioContextClass();
	const oscillator = context.createOscillator();
	const gain = context.createGain();
	oscillator.frequency.value = frequency;
	gain.gain.setValueAtTime(0.035, context.currentTime);
	gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
	oscillator.connect(gain);
	gain.connect(context.destination);
	oscillator.start();
	oscillator.stop(context.currentTime + duration);
	oscillator.addEventListener("ended", () => context.close());
}

export function successFeedback() {
	navigator.vibrate?.([16, 30, 22]);
	tone(660);
	window.setTimeout(() => tone(880), 75);
}

export function selectionFeedback() {
	navigator.vibrate?.(10);
	tone(520, 0.04);
}

export function destructiveFeedback() {
	navigator.vibrate?.([35, 25, 35]);
	tone(220, 0.12);
}
