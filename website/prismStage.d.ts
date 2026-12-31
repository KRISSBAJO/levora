/** The glass drum kit. Takes and sends the same events as the wooden one, plus `swing` ahead of a stroke. */
export function mountKit(
  canvas: HTMLCanvasElement,
  label: HTMLElement,
  rotate: HTMLElement,
  onLost: () => void,
  options?: { horns?: boolean; smoke?: boolean; angle?: number }
): (() => void) | null
