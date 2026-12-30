/**
 * Said just before something that may keep the app busy for a moment, such as opening
 * a 3D picture. A band that is playing then books its next notes first, so none is missed.
 */
const listeners = new Set<(seconds: number) => void>()
export function onBusy(listener: (seconds: number) => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export function busy(seconds = 1.2): void {
  for (const l of listeners) l(seconds)
}
