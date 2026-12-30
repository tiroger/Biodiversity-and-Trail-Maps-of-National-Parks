/** The browser's own voice. This site records nothing. */
let current: { speech: SpeechSynthesisUtterance; done?: () => void } | null = null;
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function hush() {
  if (canSpeak()) speechSynthesis.cancel();
  const last = current;
  current = null;
  last?.done?.();
}

export function say(text: string, done?: () => void) {
  if (!canSpeak()) return;
  hush();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "en-US";
  speech.rate = 0.9;
  // Something newer may already be speaking by the time this one reports its end.
  speech.onend = speech.onerror = () => { if (current?.speech === speech) { current = null; done?.(); } };
  current = { speech, done };
  speechSynthesis.speak(speech);
}
if (typeof window !== "undefined") addEventListener("pagehide", hush);
