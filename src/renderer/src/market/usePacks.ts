import { useCallback, useEffect, useState } from 'react'
import { builtInGrooveId } from '@shared/builtinGrooves'
import { FEELS, type Groove } from '@shared/groove'
import type { Kit } from '@shared/kit'
import { missingParts, planAdd, planRemove, type Pack, type PackRecord } from '@shared/packs/pack'
import type { PackSample } from '@shared/packs/packFile'
import { TIME_SIGNATURES } from '@shared/types'
import { useGrooves, usePerformance } from '../audio/PerformanceContext'
import type { OwnSound } from '@shared/band/ownSounds'
import { bridge } from '../bridge'
import { dropPackSounds, keepPackSounds, removeOwnSound, soundInUse } from '../keys/ownSounds'
import { useSettings } from '../settings/SettingsContext'

export type Standing = 'new' | 'added' | 'partly' | 'update'

/** The packs on this computer, and adding, removing and staging them. */
export function usePacks() {
  const { settings, update } = useSettings()
  const { refreshGrooves } = useGrooves()
  const perf = usePerformance()
  const [records, setRecords] = useState<PackRecord[]>([])
  const [kits, setKits] = useState<Kit[]>([])
  const [grooves, setGrooves] = useState<Groove[]>([])
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    const [r, k, g] = await Promise.all([bridge.listPacks(), bridge.listKits(), bridge.listGrooves()])
    setRecords(r)
    setKits(k)
    setGrooves(g)
    setReady(true)
    return { records: r, have: { kits: k, grooves: g } }
  }, [])

  const added = (id: string): PackRecord | undefined => records.find((r) => r.id === id && r.state === 'added')
  const standing = (pack: Pack): Standing => {
    const r = added(pack.id)
    if (!r) return 'new'
    if (JSON.stringify(r.pack) !== JSON.stringify(pack)) return 'update'
    return missingParts(pack, { kits, grooves }).length ? 'partly' : 'added'
  }

  /** Adds a pack, all of it or none of it. */
  const add = async (pack: Pack, samples: PackSample[] = [], voices: OwnSound[] = []): Promise<{ kept: number }> => {
    const { records, have } = await refresh()
    const old = records.find((r) => r.id === pack.id)
    if (old?.state === 'made') throw new Error('You made this pack, so everything in it is already here.')
    const plan = planAdd(pack, have, old?.pack ?? null)
    const here = new Set((await bridge.listSamples()).map((s) => s.id))
    const undo: (() => Promise<unknown>)[] = []
    const brought: string[] = []
    try {
      for (const id of await keepPackSounds(voices)) undo.unshift(() => removeOwnSound(id))
      for (const s of samples) {
        if (here.has(s.id)) continue
        const { id } = await bridge.importSample(s.name, s.bytes)
        brought.push(id)
        undo.unshift(() => bridge.deleteSample(id))
      }
      for (const k of plan.kits) {
        const was = have.kits.find((h) => h.id === k.id)
        await bridge.saveKit(k)
        undo.unshift(() => (was ? bridge.saveKit(was) : bridge.deleteKit(k.id)))
      }
      for (const g of plan.grooves) {
        const was = have.grooves.find((h) => h.id === g.id)
        await bridge.saveGroove(g)
        undo.unshift(() => (was ? bridge.saveGroove(was) : bridge.deleteGroove(g.id)))
      }
      await bridge.savePack({ id: pack.id, state: 'added', pack, brought: [...(old?.brought ?? []), ...brought], at: new Date().toISOString() })
    } catch (err) {
      for (const back of undo) await back().catch(() => undefined)
      await refresh()
      throw err
    }
    for (const k of plan.drop.kits) await bridge.deleteKit(k.id)
    for (const g of plan.drop.grooves) await bridge.deleteGroove(g.id)
    await letGo(plan.drop)
    const live = plan.kits.find((k) => k.id === settings?.activeKitId)
    if (live) void perf?.loadKit(live)
    await Promise.all([refresh(), refreshGrooves()])
    return { kept: plan.kept.length }
  }

  /** The stage goes back to Levora's own where it was using something that has gone. */
  const letGo = async (gone: { kits: { id: string }[]; grooves: { id: string }[] }): Promise<void> => {
    if (!settings) return
    if (gone.kits.some((k) => k.id === settings.activeKitId)) await update({ activeKitId: '' })
    const slots = structuredClone(settings.grooveSlots)
    let changed = false
    for (const sig of TIME_SIGNATURES) for (const feel of FEELS) {
      if (!gone.grooves.some((g) => g.id === slots[sig][feel])) continue
      slots[sig][feel] = builtInGrooveId(sig, feel)
      changed = true
    }
    if (changed) await update({ grooveSlots: slots })
  }

  /** Takes a pack away. Anything changed since it came stays. */
  const remove = async (id: string): Promise<{ kept: number }> => {
    const { records, have } = await refresh()
    const record = records.find((r) => r.id === id && r.state === 'added')
    if (!record) return { kept: 0 }
    const plan = planRemove(record.pack, have)
    await letGo(plan)
    for (const k of plan.kits) await bridge.deleteKit(k.id)
    for (const g of plan.grooves) await bridge.deleteGroove(g.id)
    // A recording another kit has come to use is refused, and stays.
    for (const s of record.brought) await bridge.deleteSample(s).catch(() => undefined)
    // So do the maker's sounds, where a scene or a recorded part here plays them.
    const recorded = perf?.parts.getState().parts ?? []
    await dropPackSounds(id, (sound) => soundInUse(sound, recorded)).catch(() => undefined)
    await bridge.deletePack(id)
    await Promise.all([refresh(), refreshGrooves()])
    return { kept: plan.kept.length }
  }

  const keepMade = async (pack: Pack): Promise<void> => {
    await bridge.savePack({ id: pack.id, state: 'made', pack, brought: [], at: new Date().toISOString() })
    await refresh()
  }
  const forgetMade = async (id: string): Promise<void> => {
    await bridge.deletePack(id)
    await refresh()
  }

  useEffect(() => { void refresh().catch(() => setReady(true)) }, [refresh])
  return { records, kits, grooves, ready, standing, added, add, remove, keepMade, forgetMade }
}
export type Packs = ReturnType<typeof usePacks>
