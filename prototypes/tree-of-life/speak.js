/** The browser's own voice. Nothing is recorded or sent anywhere by this page. */
export const canSpeak = "speechSynthesis" in window;
let current = null;

export function hush() {
  if (canSpeak) speechSynthesis.cancel();
  const speech = current;
  current = null;
  speech?.done?.();
}

export function say(text, done) {
  if (!canSpeak) return;
  hush();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "en-US";
  speech.rate = 0.9;
  speech.done = done;
  // Something newer may already be speaking by the time this one reports its end.
  speech.onend = speech.onerror = () => { if (current === speech) { current = null; done?.(); } };
  current = speech;
  speechSynthesis.speak(speech);
}
addEventListener("pagehide", hush);
