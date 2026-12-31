/** Waits for a closed dialog and what lies behind it to fade before it is taken off the page. */
export function afterLeaving(dialog: HTMLDialogElement, done: () => void) {
  void Promise.allSettled(dialog.getAnimations({ subtree: true }).map((animation) => animation.finished)).then(done);
}
