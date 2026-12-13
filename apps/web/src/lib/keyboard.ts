const STORAGE_KEY = "bhashacheck.keyboard";
const DESKTOP_QUERY = "(hover: hover) and (pointer: fine)";

const listeners = new Set<() => void>();

export function hasKeyboard(): boolean {
  return (
    window.matchMedia(DESKTOP_QUERY).matches || window.sessionStorage.getItem(STORAGE_KEY) !== null
  );
}

export function confirmKeyboard(event: KeyboardEvent): void {
  if (event.key.length !== 1) return;
  window.sessionStorage.setItem(STORAGE_KEY, "confirmed");
  listeners.forEach((notify) => notify());
}

export function onKeyboardChange(notify: () => void): () => void {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", notify);
  listeners.add(notify);
  return () => {
    query.removeEventListener("change", notify);
    listeners.delete(notify);
  };
}
