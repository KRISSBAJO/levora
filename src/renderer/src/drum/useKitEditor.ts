import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BUILT_IN_KIT_ID,
  INSTRUMENTS,
  builtInKit,
  createKit,
  evenLayerCeilings,
  isBuiltIn,
  type InstrumentId,
  type InstrumentSettings,
  type Kit,
  type SampleInfo,
  type SampleRef
} from '@shared/kit'
import { bridge } from '../bridge'
import { errorMessage } from '../ipcError'
import { usePerformance } from '../audio/PerformanceContext'
import { useSettings } from '../settings/SettingsContext'

export interface Notice {
  tone: 'info' | 'error'
  text: string
}

const SAVE_DELAY = 400

/**
 * Drum Studio state: the kit being edited is always the kit that plays, so
 * every change is heard on the next hit. Edits apply to the engine at once
 * and are saved shortly after the last change.
 */
export function useKitEditor() {
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const [kits, setKits] = useState<Kit[]>([builtInKit()])
  const [samples, setSamples] = useState<SampleInfo[]>([])
  const [kit, setKitState] = useState<Kit>(builtInKit())
  // Latest kit for edits that arrive faster than React re-renders (several drops at once).
  const kitRef = useRef<Kit>(kit)
  const setKit = useCallback((k: Kit) => {
    kitRef.current = k
    setKitState(k)
  }, [])
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<Kit | null>(null)
  const activeId = settings?.activeKitId || BUILT_IN_KIT_ID

  const refresh = useCallback(async () => {
    const [k, s] = await Promise.all([bridge.listKits(), bridge.listSamples()])
    setKits(k)
    setSamples(s)
    return k
  }, [])

  useEffect(() => {
    let alive = true
    refresh()
      .then((list) => {
        // Already showing this kit (with possibly unsaved edits): keep it.
        if (!alive || kitRef.current.id === activeId) return
        setKit(list.find((k) => k.id === activeId) ?? builtInKit())
      })
      .catch((err) => alive && setNotice({ tone: 'error', text: errorMessage(err) }))
    return () => {
      alive = false
    }
  }, [activeId, refresh, setKit])

  const flush = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const k = pending.current
    pending.current = null
    if (!k) return
    try {
      const saved = await bridge.saveKit(k)
      setKits((list) => list.map((x) => (x.id === saved.id ? saved : x)))
    } catch (err) {
      setNotice({ tone: 'error', text: `Could not save the kit: ${errorMessage(err)}` })
    }
  }, [])

  // Save anything pending when leaving the Drum Studio.
  useEffect(() => () => void flush(), [flush])

  /** Switches the band to another kit. */
  const selectKit = useCallback(
    async (id: string) => {
      await flush()
      await update({ activeKitId: id === BUILT_IN_KIT_ID ? '' : id })
      setNotice(null)
    },
    [flush, update]
  )

  /** Saves a new kit and makes it the one that plays. */
  const adopt = useCallback(
    async (draft: Kit, text?: string) => {
      const saved = await bridge.saveKit(draft)
      await refresh()
      setKit(saved)
      void perf?.loadKit(saved)
      await update({ activeKitId: saved.id })
      // Keep an earlier message from the same action (e.g. "Imported 2 samples.").
      if (text) setNotice((prev) => (prev?.tone === 'info' ? { tone: 'info', text: `${prev.text} ${text}` } : { tone: 'info', text }))
      return saved
    },
    [perf, refresh, update, setKit]
  )

  /**
   * Applies an edit. The built-in kit is never changed: the first edit makes
   * an editable copy and switches to it.
   */
  const edit = useCallback(
    async (change: (k: Kit) => Kit) => {
      let base = kitRef.current
      if (isBuiltIn(base)) {
        base = await adopt(
          { ...base, id: '', name: 'My kit' },
          'Made an editable copy called "My kit". The built-in kit is unchanged.'
        )
      }
      const next = change(base)
      setKit(next)
      void perf?.loadKit(next)
      pending.current = next
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => void flush(), SAVE_DELAY)
    },
    [adopt, perf, flush, setKit]
  )

  const editInstrument = useCallback(
    (id: InstrumentId, patch: Partial<InstrumentSettings>) =>
      edit((k) => ({ ...k, instruments: { ...k.instruments, [id]: { ...k.instruments[id], ...patch } } })),
    [edit]
  )

  /** Imports WAV files into the library. Returns those that worked. */
  const importFiles = useCallback(
    async (files: File[]): Promise<SampleInfo[]> => {
      setBusy(true)
      const done: SampleInfo[] = []
      const problems: string[] = []
      for (const file of files) {
        if (!/\.wav$/i.test(file.name)) {
          problems.push(`${file.name}: only .wav files are supported`)
          continue
        }
        try {
          done.push(await bridge.importSample(file.name, await file.arrayBuffer()))
        } catch (err) {
          problems.push(`${file.name}: ${errorMessage(err)}`)
        }
      }
      setSamples(await bridge.listSamples().catch(() => samples))
      setBusy(false)
      if (problems.length) setNotice({ tone: 'error', text: problems.join(' · ') })
      else if (done.length) setNotice({ tone: 'info', text: `Imported ${done.length} sample${done.length === 1 ? '' : 's'}.` })
      return done
    },
    [samples]
  )

  /**
   * Adds samples to an instrument. With no layer chosen they go into the
   * loudest layer as round-robin variations (a new layer if there is none).
   */
  const assign = useCallback(
    (id: InstrumentId, refs: SampleRef[], layerIndex?: number) => {
      if (refs.length === 0) return
      void edit((k) => {
        const inst = k.instruments[id]
        const layers = inst.layers.map((l) => ({ ...l, samples: [...l.samples] }))
        if (layers.length === 0) layers.push({ maxVelocity: 1, samples: [] })
        const target = layers[layerIndex ?? layers.length - 1] ?? layers[layers.length - 1]
        for (const r of refs) if (!target.samples.some((s) => s.sampleId === r.sampleId)) target.samples.push(r)
        return { ...k, instruments: { ...k.instruments, [id]: { ...inst, layers } } }
      })
    },
    [edit]
  )

  const addLayer = useCallback(
    (id: InstrumentId) =>
      edit((k) => {
        const inst = k.instruments[id]
        const layers = [...inst.layers.map((l) => ({ ...l })), { maxVelocity: 1, samples: [] }]
        const ceilings = evenLayerCeilings(layers.length)
        layers.forEach((l, i) => (l.maxVelocity = ceilings[i]))
        return { ...k, instruments: { ...k.instruments, [id]: { ...inst, layers } } }
      }),
    [edit]
  )

  const updateLayers = useCallback(
    (id: InstrumentId, layers: InstrumentSettings['layers']) => editInstrument(id, { layers }),
    [editInstrument]
  )

  /* ---------- kit management ---------- */

  const run = useCallback(async (action: () => Promise<void>) => {
    try {
      setBusy(true)
      await action()
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }, [])

  const normalize = (name:string) => name.toLowerCase().replace(/^\d+[ _-]+/, '').replace(/[^a-z0-9]/g,'')
  const matches = INSTRUMENTS.flatMap(({id,name})=>{
    const hits=samples.filter(s=>normalize(s.name)===normalize(name))
    return hits.length===1 ? [{id,sample:hits[0]}] : []
  })
  const buildMatchedKit = () => run(async()=>{
    const draft=createKit('', 'Levora WAV kit')
    for(const {id,sample} of matches){
      draft.instruments[id].layers=[{maxVelocity:1,samples:[{sampleId:sample.id,name:sample.name}]}]
    }
    await adopt(draft,`Assigned ${matches.length} drums by filename. Click any drum to hear it.`)
  })
  const newKit = () => run(async () => void (await adopt(createKit('', 'New kit'), 'New kit created. Drop WAV files on the drums to build it.')))
  const duplicate = () => run(async () => void (await adopt({ ...kit, id: '', name: `${kit.name.replace(/ \(built-in\)$/, '')} copy` })))
  const rename = (name: string) => edit((k) => ({ ...k, name: name.slice(0, 80) }))
  const remove = () =>
    run(async () => {
      await bridge.deleteKit(kit.id)
      await update({ activeKitId: '' })
      await refresh()
      setNotice({ tone: 'info', text: `Deleted "${kit.name}". The built-in kit is playing.` })
    })
  const importKit = () =>
    run(async () => {
      const imported = await bridge.importKit()
      if (!imported) return
      await refresh()
      await update({ activeKitId: imported.id })
      setNotice({ tone: 'info', text: `Imported "${imported.name}".` })
    })
  const exportKit = () =>
    run(async () => {
      await flush()
      const result = await bridge.exportKit(kit.id)
      if (result.saved) setNotice({ tone: 'info', text: `Exported to ${result.path}` })
      else if (!window.levora) setNotice({ tone: 'info', text: 'Export is available in the desktop app.' })
    })

  return {
    kit,
    kits,
    samples,
    notice,
    setNotice,
    busy,
    selectKit,
    editInstrument,
    importFiles,
    assign,
    addLayer,
    updateLayers,
    newKit,
    buildMatchedKit,
    matchCount:matches.length,
    duplicate,
    rename,
    remove,
    importKit,
    exportKit,
    audition: (id: InstrumentId, velocity: number) => void perf?.engine.audition(id, velocity)
  }
}

export type KitEditor = ReturnType<typeof useKitEditor>
