import { useEffect, useEffectEvent } from "react";

export type ShortcutHandlers = {
  toggleHelp: () => void;
  playPause: () => void;
  playActiveSegment: () => void;
  stepSpeed: (direction: 1 | -1) => void;
  verifyAndNext: () => void;
  stepSegment: (direction: 1 | -1) => void;
  seek: (direction: 1 | -1) => void;
};

const SHORTCUT_SCOPE = ".seg-list, .wf-controls, .wf-scrub, .waveform-panel";

function inScope(target: EventTarget | null): boolean {
  if (target === document.body) return true;
  return target instanceof Element && target.closest(SHORTCUT_SCOPE) !== null;
}

function isSpeedKey(event: KeyboardEvent, keys: readonly string[], code: string): boolean {
  return event.ctrlKey && event.shiftKey && (event.code === code || keys.includes(event.key));
}

function seekDirection(event: KeyboardEvent): 1 | -1 | null {
  const mac = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!modifier || !event.shiftKey || event.altKey || event.isComposing) return null;
  if (event.code === "BracketLeft" || event.key === "[" || event.key === "{") return -1;
  if (event.code === "BracketRight" || event.key === "]" || event.key === "}") return 1;
  return null;
}

export function useEditorShortcuts(handlers: ShortcutHandlers, modalOpen: boolean): void {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey && event.key === "/") {
      event.preventDefault();
      handlers.toggleHelp();
      return;
    }
    if (modalOpen || !inScope(event.target)) return;
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    const seek = seekDirection(event);
    if (seek !== null) {
      event.stopPropagation();
      run(() => handlers.seek(seek));
    } else if (event.shiftKey && event.code === "Space") {
      run(event.ctrlKey ? handlers.playActiveSegment : handlers.playPause);
    } else if (isSpeedKey(event, [">", "."], "Period")) {
      run(() => handlers.stepSpeed(1));
    } else if (isSpeedKey(event, ["<", ","], "Comma")) {
      run(() => handlers.stepSpeed(-1));
    } else if (event.shiftKey && event.key === "Enter") {
      run(handlers.verifyAndNext);
    } else if (event.key === "Tab") {
      run(() => handlers.stepSegment(event.shiftKey ? -1 : 1));
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);
}
