import { useCallback, useEffect, useRef, useState } from 'react'
import { builtInGrooveId } from '@shared/builtinGrooves'
import { createGroove, isBuiltInGroove, type Feel, type Groove } from '@shared/groove'
import type { TimeSignature } from '@shared/types'
import { bridge } from '../bridge'
import { errorMessage } from '../ipcError'
import { useGrooves } from '../audio/PerformanceContext'
import { useSettings } from '../settings/SettingsContext'
import { getEditGroove, setEditGroove } from './selection'

export interface Notice {
  tone: 'info' | 'error'
  text: string
}

const SAVE_DELAY = 400

/**
 * Pattern Editor state. Built-in grooves are read-only: the first edit saves
 * an editable copy and switches to it. Edits are saved shortly after the
 * last change; the stage picks up the new version on its next downbeat.
 */
export function useGrooveEditor() {
  const { grooves, refreshGrooves } = useGrooves()
  const { settings, update } = useSettings()
  const [groove, setGrooveState] = useState<Groove | null>(null)
  const grooveRef = useRef<Groove | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<Groove | null>(null)
  const copying = useRef<Promise<Groove> | null>(null)

  const setGroove = useCallback((g: Groove | null) => {
    grooveRef.current = g
    setGrooveState(g)
  }, [])

  // Open the groove chosen in the library, or the 4/4 worship groove.
  useEffect(() => {
    if (grooveRef.current || grooves.length === 0) return
    const wanted = getEditGroove() || builtInGrooveId(settings?.defaultTimeSignature ?? '4/4', 'worship')
    setGroove(grooves.find((g) => g.id === wanted) ?? grooves[0])
  }, [grooves, settings?.defaultTimeSignature, setGroove])

  const flush = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const g = pending.current
    pending.current = null
    if (!g) return
    try {
      await bridge.saveGroove(g)
      await refreshGrooves()
    } catch (err) {
      setNotice({ tone: 'error', text: `Could not save the groove: ${errorMessage(err)}` })
    }
  }, [refreshGrooves])

  useEffect(() => () => void flush(), [flush])

  const open = useCallback(
    async (id: string) => {
      await flush()
      const g = grooves.find((x) => x.id === id)
      if (!g) return
      setEditGroove(id)
      setGroove(g)
      setNotice(null)
    },
    [flush, grooves, setGroove]
  )

  /** Saves a new groove and opens it. */
  const adopt = useCallback(
    async (draft: Groove, text?: string): Promise<Groove> => {
      const saved = await bridge.saveGroove(draft)
      await refreshGrooves()
      setEditGroove(saved.id)
      setGroove(saved)
      if (text) setNotice({ tone: 'info', text })
      return saved
    },
    [refreshGrooves, setGroove]
  )

  /** Applies an edit (the first edit of a built-in groove makes a copy). */
  const edit = useCallback(
    async (change: (g: Groove) => Groove) => {
      let base = grooveRef.current
      if (!base) return
      if (isBuiltInGroove(base)) {
        // Several quick edits share one copy.
        copying.current ??= adopt(
          { ...base, id: '', name: `${base.name} (my version)` },
          `Made an editable copy, "${base.name} (my version)". The built-in groove is unchanged.`
        )
        try {
          base = await copying.current
        } finally {
          copying.current = null
        }
        base = grooveRef.current ?? base
      }
      const next = change(base)
      setGroove(next)
      pending.current = next
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => void flush(), SAVE_DELAY)
    },
    [adopt, flush, setGroove]
  )

  const run = useCallback(async (action: () => Promise<void>) => {
    try {
      await action()
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) })
    }
  }, [])

  const newGroove = (sig: TimeSignature, feel: Feel) =>
    run(async () => {
      await flush()
      await adopt(createGroove('', `New ${sig} groove`, sig, feel), 'New groove. Click the grid to add notes, or import a MIDI file.')
    })
  const duplicate = () =>
    run(async () => {
      const g = grooveRef.current
      if (!g) return
      await flush()
      await adopt({ ...g, id: '', name: `${g.name.replace(/ \(my version\)$/, '')} copy` }, `Duplicated "${g.name}".`)
    })
  const remove = () =>
    run(async () => {
      const g = grooveRef.current
      if (!g || isBuiltInGroove(g)) return
      pending.current = null
      await bridge.deleteGroove(g.id)
      // Anywhere it was on stage, the built-in groove takes over.
      if (settings) {
        const slots = structuredClone(settings.grooveSlots)
        let changed = false
        for (const sig of Object.keys(slots) as TimeSignature[]) {
          for (const feel of ['worship', 'praise'] as const) {
            if (slots[sig][feel] === g.id) {
              slots[sig][feel] = ''
              changed = true
            }
          }
        }
        if (changed) await update({ grooveSlots: slots })
      }
      const list = await refreshGrooves()
      const fallback = list.find((x) => x.id === builtInGrooveId(g.timeSignature, g.feel)) ?? list[0]
      setEditGroove(fallback.id)
      setGroove(fallback)
      setNotice({ tone: 'info', text: `Deleted "${g.name}".` })
    })

  /** Puts a groove on the Live Stage for its time signature and a feel. */
  const useOnStage = useCallback(
    async (g: Groove, feel: Feel) => {
      if (!settings) return
      await flush()
      const slots = structuredClone(settings.grooveSlots)
      slots[g.timeSignature][feel] = isBuiltInGroove(g) && g.id === builtInGrooveId(g.timeSignature, feel) ? '' : g.id
      await update({ grooveSlots: slots })
    },
    [flush, settings, update]
  )

  return { groove, grooves, notice, setNotice, open, edit, newGroove, duplicate, remove, useOnStage, flush }
}

/**
 * The groove the stage plays for a time signature and feel: the chosen one
 * if it still exists in that meter, otherwise the built-in one (the same
 * rule the performance uses).
 */
export function stageGrooveId(
  settings: { grooveSlots: Record<TimeSignature, Record<Feel, string>> } | null,
  sig: TimeSignature,
  feel: Feel,
  grooves: Groove[]
): string {
  const id = settings?.grooveSlots[sig]?.[feel]
  return id && grooves.some((g) => g.id === id && g.timeSignature === sig) ? id : builtInGrooveId(sig, feel)
}

export type GrooveEditor = ReturnType<typeof useGrooveEditor>
