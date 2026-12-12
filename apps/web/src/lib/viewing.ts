import { useSyncExternalStore } from "react";

const STORAGE_KEY = "bhashacheck.viewingAs";

export function viewedUserId(): string | null {
  return window.sessionStorage.getItem(STORAGE_KEY);
}

export function forgetViewedUser(): void {
  window.sessionStorage.removeItem(STORAGE_KEY);
}

export function openViewOf(userId: string): void {
  window.sessionStorage.setItem(STORAGE_KEY, userId);
  window.location.assign("/projects");
}

export function closeView(): void {
  forgetViewedUser();
  window.location.assign("/projects");
}

const unchanging = () => () => undefined;

export function useIsViewing(): boolean {
  return useSyncExternalStore(
    unchanging,
    () => viewedUserId() !== null,
    () => false,
  );
}
