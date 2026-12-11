const MUTED = (alpha: number) => `hsla(220, 8%, 55%, ${alpha})`;

export function speakerColor(id: number | null, alpha = 1): string {
  if (id === 1) return `rgba(91, 60, 196, ${alpha})`;
  if (id === null || id < 1) return MUTED(alpha);
  const hue = ((id - 1) * 137.508 + 260) % 360;
  return `hsla(${hue.toFixed(3)}, 62%, 44%, ${alpha})`;
}

export function hasOwnColor(id: number | null): boolean {
  return id !== null && id > 1;
}
