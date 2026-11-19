export type Playhead = {
  timeMs: number;
  durationMs: number;
  viewStartMs: number;
  viewEndMs: number;
  playing: boolean;
  playingSegmentId: string | null;
};

export type PlayheadStore = {
  get: () => Playhead;
  set: (patch: Partial<Playhead>) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createPlayheadStore(durationMs: number): PlayheadStore {
  let state: Playhead = {
    timeMs: 0,
    durationMs,
    viewStartMs: 0,
    viewEndMs: durationMs,
    playing: false,
    playingSegmentId: null,
  };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (patch) => {
      state = { ...state, ...patch };
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
