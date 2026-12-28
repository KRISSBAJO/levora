import { bridge } from '../bridge'
import { readLook } from '../display/looks'
import type { ScreenData } from '../display/frame'

/** The projector window from Levora, there and back: opens it, shows a test slide, and waits to hear it answer. */
export function testScreen(target: number | undefined, tell: (state: 'waiting' | 'on' | 'failed' | 'closed') => void): () => void {
  const token = crypto.randomUUID()
  const pipe = new BroadcastChannel('levora-screen-' + token)
  let popup: Window | null = null
  let open = true
  let heard = false
  const end = (state: 'failed' | 'closed'): void => {
    if (!open) return
    open = false
    clearTimeout(timer)
    pipe.postMessage('close')
    pipe.close()
    if (bridge.songDisplay) void bridge.songDisplay('close').catch(() => undefined)
    popup?.close()
    tell(state)
  }
  let timer = setTimeout(() => end('failed'), 10_000)
  const slide: ScreenData = { text: 'Can you read this\nfrom the back row?', blank: false, look: readLook() }
  pipe.onmessage = ({ data }) => {
    if (data === 'closed') return end('closed')
    if (data !== 'ready') return
    pipe.postMessage(slide)
    if (heard) return
    heard = true
    clearTimeout(timer)
    // A forgotten test slide must not be what people walk in to.
    timer = setTimeout(() => end('closed'), 120_000)
    tell('on')
  }
  tell('waiting')
  if (bridge.songDisplay) void bridge.songDisplay(token, target).catch(() => end('failed'))
  else {
    popup = window.open('#/display/' + token, 'levora-' + token, 'popup,width=960,height=540')
    if (!popup) setTimeout(() => end('failed'))
  }
  return () => end('closed')
}
