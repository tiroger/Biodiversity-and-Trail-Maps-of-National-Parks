/**
 * Opens a window whose first field is ready to type in. A phone opens its
 * keyboard only for a tap. Without one, the field would look ready and the
 * keyboard would stay away, so there it waits to be tapped.
 */
export function showTyping(window: HTMLDialogElement) {
  window.showModal();
  if (matchMedia("(hover: none)").matches && !navigator.userActivation?.isActive) window.focus();
}
