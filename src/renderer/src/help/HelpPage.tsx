import { useMemo, useState, type ReactNode } from 'react'
import {
  CATEGORIES,
  GUIDES,
  TUTORIALS,
  searchGuides,
  type HelpBlock,
  type HelpGuide,
  type Tutorial
} from '@shared/help/content'
import { findRoute, type RouteId } from '../navigation'

const PROGRESS_KEY = 'levora.help'

/** Tutorial steps marked done, as "tutorial:step". Kept on this computer. */
function readDone(): Set<string> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? '{}')
    return new Set(Array.isArray(raw.done) ? raw.done.filter((d: unknown) => typeof d === 'string') : [])
  } catch {
    return new Set()
  }
}

function useProgress(): [Set<string>, (key: string, on: boolean) => void, (tutorial: string) => void] {
  const [done, setDone] = useState(readDone)
  // Each change builds on the latest progress, so quick taps all count.
  const change = (edit: (prev: Set<string>) => Set<string>): void =>
    setDone((prev) => {
      const next = edit(prev)
      try {
        window.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ done: [...next] }))
      } catch {
        /* storage full or blocked: progress just is not kept */
      }
      return next
    })
  const mark = (key: string, on: boolean): void =>
    change((prev) => {
      const next = new Set(prev)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })
  const reset = (tutorial: string): void => change((prev) => new Set([...prev].filter((k) => !k.startsWith(`${tutorial}:`))))
  return [done, mark, reset]
}

type View = { kind: 'home' } | { kind: 'guide'; id: string } | { kind: 'tutorial'; id: string }

/** Phase 12C: guides, hands-on tutorials and troubleshooting, all offline. */
export function HelpPage({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const [view, setView] = useState<View>({ kind: 'home' })
  const [query, setQuery] = useState('')
  const [done, mark, reset] = useProgress()
  const results = useMemo(() => searchGuides(query), [query])

  const guide = view.kind === 'guide' ? GUIDES.find((g) => g.id === view.id) : undefined
  const tutorial = view.kind === 'tutorial' ? TUTORIALS.find((t) => t.id === view.id) : undefined
  const back = (
    <button type="button" onClick={() => setView({ kind: 'home' })} className="text-sm font-semibold text-accent hover:underline">
      ← All help
    </button>
  )

  if (guide) return <GuideView guide={guide} back={back} onNavigate={onNavigate} onOpen={(id) => setView({ kind: 'guide', id })} />
  if (tutorial)
    return <TutorialView tutorial={tutorial} back={back} done={done} mark={mark} reset={reset} onNavigate={onNavigate} />

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 lg:px-10">
      <h1 className="text-3xl font-semibold tracking-tight">Help</h1>
      <button className="studio-link" onClick={() => onNavigate('credits')}>Credits &amp; licenses</button>
      <p className="mt-1 text-muted">Guides and tutorials for running worship with Levora. Everything here works offline.</p>

      <input
        type="search"
        aria-label="Search help"
        placeholder="Search: tempo, pedal, backup, no sound…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="mt-6 h-12 w-full rounded-xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"
      />

      {query.trim() ? (
        <section aria-label="Search results" className="mt-6">
          {results.length === 0 ? (
            <p className="text-muted">Nothing matches “{query.trim()}”. Try another word, or see Troubleshooting.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {results.map((g) => (
                <li key={g.id}>
                  <GuideCard guide={g} onOpen={() => setView({ kind: 'guide', id: g.id })} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          <section aria-label="Tutorials" className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted">Tutorials</h2>
            <ul className="mt-3 grid gap-3 md:grid-cols-3">
              {TUTORIALS.map((t) => {
                const n = t.steps.filter((s) => done.has(`${t.id}:${s.id}`)).length
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setView({ kind: 'tutorial', id: t.id })}
                      className="flex h-full w-full flex-col rounded-2xl border border-line bg-surface p-5 text-left hover:border-accent"
                    >
                      <span className="text-lg font-semibold">{t.title}</span>
                      <span className="mt-1 flex-1 text-sm text-muted">{t.summary}</span>
                      <span className="mt-4 flex items-center gap-2 text-xs text-muted">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                          <span className="block h-full bg-accent" style={{ width: `${(n / t.steps.length) * 100}%` }} />
                        </span>
                        {n === t.steps.length ? 'Done' : `${n} of ${t.steps.length} · about ${t.minutes} min`}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          {CATEGORIES.map((c) => {
            const guides = GUIDES.filter((g) => g.category === c.id)
            if (!guides.length) return null
            return (
              <section key={c.id} aria-label={c.label} className="mt-8">
                <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted">{c.label}</h2>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                  {guides.map((g) => (
                    <li key={g.id}>
                      <GuideCard guide={g} onOpen={() => setView({ kind: 'guide', id: g.id })} />
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </>
      )}
    </div>
  )
}

function GuideCard({ guide, onOpen }: { guide: HelpGuide; onOpen(): void }) {
  return (
    <button type="button" onClick={onOpen} className="h-full w-full rounded-2xl border border-line bg-surface p-4 text-left hover:border-accent">
      <span className="block font-semibold">{guide.title}</span>
      <span className="mt-1 block text-sm text-muted">{guide.summary}</span>
    </button>
  )
}

function OpenScreen({ screen, onNavigate }: { screen?: string; onNavigate(id: RouteId): void }) {
  if (!screen) return null
  const route = findRoute(screen)
  return (
    <button
      type="button"
      onClick={() => onNavigate(route.id)}
      className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised"
    >
      Open {route.label}
    </button>
  )
}

function GuideView({
  guide,
  back,
  onNavigate,
  onOpen
}: {
  guide: HelpGuide
  back: ReactNode
  onNavigate(id: RouteId): void
  onOpen(id: string): void
}) {
  const related = GUIDES.filter((g) => g.category === guide.category && g.id !== guide.id)
  return (
    <article aria-label={guide.title} className="mx-auto max-w-3xl px-6 py-8 lg:px-10">
      {back}
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{guide.title}</h1>
          <p className="mt-1 text-muted">{guide.summary}</p>
        </div>
        <OpenScreen screen={guide.screen} onNavigate={onNavigate} />
      </div>
      {guide.sections.map((s) => (
        <section key={s.heading} className="mt-8">
          <h2 className="text-xl font-semibold">{s.heading}</h2>
          {s.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </section>
      ))}
      {related.length > 0 && (
        <nav aria-label="Related guides" className="mt-10 border-t border-line pt-6">
          <div className="text-sm font-semibold uppercase tracking-[0.12em] text-muted">Related</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {related.map((g) => (
              <button key={g.id} type="button" onClick={() => onOpen(g.id)} className="rounded-xl border border-line px-3 py-2 text-sm hover:bg-raised">
                {g.title}
              </button>
            ))}
          </div>
        </nav>
      )}
    </article>
  )
}

function Block({ block }: { block: HelpBlock }) {
  switch (block.kind) {
    case 'p':
      return <p className="mt-3 leading-relaxed">{block.text}</p>
    case 'list':
      return (
        <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed">
          {block.items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )
    case 'steps':
      return (
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 leading-relaxed">
          {block.items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
      )
    case 'keys':
      return (
        <table className="mt-3 w-full text-sm">
          <tbody className="divide-y divide-line">
            {block.rows.map(([key, does]) => (
              <tr key={key}>
                <td className="w-44 py-2 pr-4">
                  <kbd className="rounded-md border border-line bg-raised px-2 py-0.5 font-mono text-xs">{key}</kbd>
                </td>
                <td className="py-2">{does}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )
    case 'tip':
      return <p className="mt-3 rounded-xl border border-accent/40 bg-accent-soft p-3 text-sm">Tip: {block.text}</p>
    case 'warn':
      return <p className="mt-3 rounded-xl border border-danger/40 bg-danger/5 p-3 text-sm">Important: {block.text}</p>
  }
}

function TutorialView({
  tutorial,
  back,
  done,
  mark,
  reset,
  onNavigate
}: {
  tutorial: Tutorial
  back: ReactNode
  done: Set<string>
  mark(key: string, on: boolean): void
  reset(tutorial: string): void
  onNavigate(id: RouteId): void
}) {
  const key = (step: string): string => `${tutorial.id}:${step}`
  const n = tutorial.steps.filter((s) => done.has(key(s.id))).length
  const next = tutorial.steps.find((s) => !done.has(key(s.id)))
  return (
    <article aria-label={tutorial.title} className="mx-auto max-w-3xl px-6 py-8 lg:px-10">
      {back}
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">{tutorial.title}</h1>
      <p className="mt-1 text-muted">{tutorial.summary}</p>
      <div className="mt-4 flex items-center gap-3 text-sm">
        <div
          role="progressbar"
          aria-label="Tutorial progress"
          aria-valuenow={n}
          aria-valuemin={0}
          aria-valuemax={tutorial.steps.length}
          className="h-2 flex-1 overflow-hidden rounded-full bg-raised"
        >
          <div className="h-full bg-accent transition-[width]" style={{ width: `${(n / tutorial.steps.length) * 100}%` }} />
        </div>
        <span className="text-muted">
          {n} of {tutorial.steps.length} done
        </span>
        {n > 0 && (
          <button type="button" onClick={() => reset(tutorial.id)} className="text-muted underline hover:text-text">
            Start again
          </button>
        )}
      </div>
      {!next && <p className="mt-4 rounded-xl border border-ok/40 p-3 text-sm">All done. Well done: you are ready for this part of a service.</p>}
      <ol aria-label="Steps" className="mt-6 flex flex-col gap-3">
        {tutorial.steps.map((s, i) => {
          const isDone = done.has(key(s.id))
          const isNext = s === next
          return (
            <li
              key={s.id}
              className={`rounded-2xl border p-4 ${isNext ? 'border-accent bg-surface' : 'border-line bg-surface'} ${isDone ? 'opacity-70' : ''}`}
            >
              <div className="flex flex-wrap items-start gap-3">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${isDone ? 'bg-accent text-accent-ink' : 'border border-line bg-raised'}`}
                  aria-hidden="true"
                >
                  {isDone ? '✓' : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold">{s.title}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{s.text}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <OpenScreen screen={s.screen} onNavigate={onNavigate} />
                    <button
                      type="button"
                      aria-pressed={isDone}
                      aria-label={`${s.title}: ${isDone ? 'done' : 'mark as done'}`}
                      onClick={() => mark(key(s.id), !isDone)}
                      className={`min-h-10 rounded-xl px-4 text-sm font-semibold ${isDone ? 'border border-line' : 'bg-accent text-accent-ink'}`}
                    >
                      {isDone ? 'Done ✓' : 'Mark as done'}
                    </button>
                  </div>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </article>
  )
}
