/// <reference lib="webworker" />
import { SIGNATURE_VOICES } from '@shared/band/signature'
import { PITCHES, renderSignature } from './signatureRender'

/** Works the signature instruments out away from the main thread, then ends. */
for (const voice of SIGNATURE_VOICES)
  for (const pitch of PITCHES[voice]) {
    const data = renderSignature(voice, pitch)
    postMessage({ voice, pitch, data }, { transfer: [data.buffer] })
  }
postMessage('done')
close()
