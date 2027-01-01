/** The browser's own voice, and the animals'. One at a time. This site records nothing. */
type Voice = { stop: () => void; done?: () => void };
let current: Voice | null = null;
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function hush() {
  const last = current;
  current = null;
  last?.stop();
  last?.done?.();
}

export function say(text: string, done?: () => void) {
  if (!canSpeak()) return;
  hush();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "en-US";
  speech.rate = 0.9;
  const voice: Voice = { stop: () => speechSynthesis.cancel(), done };
  // Something newer may already be speaking by the time this one reports its end.
  speech.onend = speech.onerror = () => { if (current === voice) { current = null; done?.(); } };
  current = voice;
  speechSynthesis.speak(speech);
}

/** Plays a recording from its start. Gives back a way to ask how many seconds in it is, or null once it is over. */
export function hear(audio: HTMLAudioElement, done: (failed: boolean) => void): () => number | null {
  hush();
  const voice: Voice = { stop: () => audio.pause(), done: () => done(false) };
  current = voice;
  const end = (failed: boolean) => { if (current === voice) { current = null; done(failed); } };
  audio.currentTime = 0;
  audio.onended = () => end(false);
  audio.play().catch(() => end(true));
  return () => (current === voice ? audio.currentTime : null);
}
if (typeof window !== "undefined") addEventListener("pagehide", hush);
