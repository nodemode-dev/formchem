let started = false;

export const reloading = (): boolean => started;

export function reloadWindow(): void {
  started = true;
  window.location.reload();
}
