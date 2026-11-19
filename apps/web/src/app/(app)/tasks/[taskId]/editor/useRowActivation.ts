import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

const ACTIVATE_MARGIN = "600px";
const KEEP_MARGIN = "1500px";
const MAX_LIVE = 24;

export type RowActivation = {
  live: ReadonlySet<string>;
  register: (id: string, element: HTMLElement | null) => (() => void) | undefined;
};

function idOf(element: Element): string | undefined {
  return element instanceof HTMLElement ? element.dataset.id : undefined;
}

function distanceFrom(view: DOMRect, element: HTMLElement): number {
  const box = element.getBoundingClientRect();
  if (box.bottom < view.top) return view.top - box.bottom;
  if (box.top > view.bottom) return box.top - view.bottom;
  return 0;
}

function capped(ids: Set<string>, distances: ReadonlyMap<string, number>): Set<string> {
  if (ids.size <= MAX_LIVE) return ids;
  const farthestFirst = [...ids].sort(
    (a, b) => (distances.get(b) ?? Infinity) - (distances.get(a) ?? Infinity),
  );
  return new Set(farthestFirst.slice(ids.size - MAX_LIVE));
}

export function useRowActivation(listRef: RefObject<HTMLElement | null>): RowActivation {
  const elements = useRef(new Map<string, HTMLElement>());
  const observers = useRef<IntersectionObserver[]>([]);
  const [live, setLive] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const root = listRef.current;
    if (!root) return;

    const distances = (): Map<string, number> => {
      const view = root.getBoundingClientRect();
      const result = new Map<string, number>();
      for (const [id, element] of elements.current) {
        result.set(id, element.contains(document.activeElement) ? -1 : distanceFrom(view, element));
      }
      return result;
    };

    const near = new IntersectionObserver(
      (entries) => {
        const entering = entries.flatMap((entry) => {
          const id = entry.isIntersecting ? idOf(entry.target) : undefined;
          return id ? [id] : [];
        });
        if (entering.length === 0) return;
        const snapshot = distances();
        setLive((current) => capped(new Set([...current, ...entering]), snapshot));
      },
      { root, rootMargin: ACTIVATE_MARGIN },
    );
    const far = new IntersectionObserver(
      (entries) => {
        const leaving = entries.flatMap((entry) => {
          const id = entry.isIntersecting ? undefined : idOf(entry.target);
          return id && !entry.target.contains(document.activeElement) ? [id] : [];
        });
        if (leaving.length === 0) return;
        setLive((current) => new Set([...current].filter((id) => !leaving.includes(id))));
      },
      { root, rootMargin: KEEP_MARGIN },
    );

    observers.current = [near, far];
    for (const element of elements.current.values()) {
      near.observe(element);
      far.observe(element);
    }
    return () => {
      near.disconnect();
      far.disconnect();
      observers.current = [];
    };
  }, [listRef]);

  const register = useCallback((id: string, element: HTMLElement | null) => {
    if (!element) return undefined;
    elements.current.set(id, element);
    for (const observer of observers.current) observer.observe(element);
    return () => {
      elements.current.delete(id);
      for (const observer of observers.current) observer.unobserve(element);
      setLive((current) => {
        if (!current.has(id)) return current;
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    };
  }, []);

  return { live, register };
}
