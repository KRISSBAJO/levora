import { bridge } from '../bridge'
import type { ScreenData } from './frame'

/** One projector: whoever opens it next closes the last one cleanly first. */
let holder: (() => void) | undefined
export function claimProjector(stop: () => void): void {
  if (holder !== stop) holder?.()
  holder = stop
}
export function releaseProjector(stop: (() => void) | undefined): void {
  if (holder === stop) holder = undefined
}

type Monitor = { availLeft: number; availTop: number; availWidth: number; availHeight: number }
type Screens = { getScreenDetails?: () => Promise<{ screens: Monitor[]; currentScreen: Monitor }> }

export type ProjectorState = 'off' | 'opening' | 'on'
/** The keys a page-turner sends, should the projector window have the keyboard. */
export type ScreenKey = 'next' | 'previous' | 'black'
export const screenKey = (key: string): ScreenKey | null =>
  /^(ArrowRight|ArrowDown|PageDown| )$/.test(key) ? 'next' : /^(ArrowLeft|ArrowUp|PageUp|Backspace)$/.test(key) ? 'previous' : /^[bB.]$/.test(key) ? 'black' : null

/** The room's screen, for a page that decides itself what is on it. */
export class Projector {
  private bus: BroadcastChannel | null = null
  private popup: Window | null = null
  private watchdog = 0
  private last: ScreenData = { text: '', blank: true }
  private state: ProjectorState = 'off'
  constructor(private on: { state(s: ProjectorState, note: string): void; key(k: ScreenKey): void; panic(): void }) {}

  send(data: ScreenData): void {
    this.last = data
    this.bus?.postMessage(data)
  }
  private say(state: ProjectorState, note: string): void {
    this.state = state
    this.on.state(state, note)
  }

  readonly stop = (note?: unknown): void => {
    window.clearTimeout(this.watchdog)
    releaseProjector(this.stop)
    const bus = this.bus
    if (!bus) return
    this.bus = null
    if (bridge.songDisplay) void bridge.songDisplay('close').catch(() => {})
    bus.postMessage('close')
    bus.close()
    if (this.popup && !this.popup.closed) this.popup.close()
    this.popup = null
    this.say('off', typeof note === 'string' ? note : '')
  }

  async open(target?: number): Promise<void> {
    if (this.bus) return
    claimProjector(this.stop)
    const token = crypto.randomUUID()
    const bus = (this.bus = new BroadcastChannel('levora-screen-' + token))
    const mine = (): boolean => this.bus === bus
    const arm = (ms: number): void => {
      window.clearTimeout(this.watchdog)
      this.watchdog = window.setTimeout(() => mine() && this.stop('The screen stopped answering. Check its cable, then start it again.'), ms)
    }
    arm(15000)
    this.say('opening', '')
    bus.onmessage = ({ data }) => {
      if (!mine()) return
      if (data === 'ready') {
        arm(9000)
        bus.postMessage(this.last)
        if (this.state !== 'on') this.say('on', '')
      } else if (data === 'panic') this.on.panic()
      else if (data === 'closed') this.stop()
      else if (typeof data?.key === 'string') this.on.key(data.key)
    }
    try {
      if (bridge.songDisplay) {
        const other = await bridge.songDisplay(token, target)
        if (mine() && !other) this.say(this.state, 'Only one screen found. Move the window to the projector and double-click it.')
        return
      }
      const win = window.open('#/display/' + token, 'levora-' + token, 'popup,width=960,height=540')
      if (!win) throw new Error('Allow pop-ups for Levora, then try again.')
      this.popup = win
      try {
        const info = await (window as Window & Screens).getScreenDetails?.()
        const other = info?.screens.find((s) => s !== info.currentScreen)
        if (other && this.popup === win) {
          win.moveTo(other.availLeft, other.availTop)
          win.resizeTo(other.availWidth, other.availHeight)
        }
      } catch {
        /* The browser leaves placing it to the person. */
      }
      if (mine()) this.say(this.state, 'Move the window to the projector and double-click it.')
    } catch (e) {
      if (mine()) this.stop(e instanceof Error ? e.message : 'The screen could not be opened.')
    }
  }
}
