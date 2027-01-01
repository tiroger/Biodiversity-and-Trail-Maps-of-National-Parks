import { useEffect, useRef } from "react";

/** Every page lets go of what was picked with the same cross, in the same corner. */
export function CloseButton({ onClose }: { onClose: () => void }) {
  return <button type="button" className="unpick" aria-label="Close" onClick={onClose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7L17 17M17 7L7 17" /></svg></button>;
}

/** Escape does the same, unless it belongs to a window that is open or a field that is being filled in. */
export function useEscape(onEscape: () => void) {
  const act = useRef(onEscape);
  useEffect(() => { act.current = onEscape; });
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]") && !(event.target as Element).closest?.("input, select, textarea")) act.current();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, []);
}
