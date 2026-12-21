import { CATEGORIES, GUIDES, TUTORIALS, type HelpBlock, type HelpGuide, type Tutorial } from './content'

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')

function block(b: HelpBlock): string {
  switch (b.kind) {
    case 'p':
      return b.text
    case 'list':
      return b.items.map((t) => `- ${t}`).join('\n')
    case 'steps':
      return b.items.map((t, i) => `${i + 1}. ${t}`).join('\n')
    case 'keys':
      return ['| Key or words | What it does |', '|---|---|', ...b.rows.map(([k, d]) => `| \`${k.replace(/\|/g, '\\|')}\` | ${d} |`)].join('\n')
    case 'tip':
      return `> **Tip:** ${b.text}`
    case 'warn':
      return `> **Important:** ${b.text}`
  }
}

const guide = (g: HelpGuide): string =>
  [`## ${g.title}`, `_${g.summary}_`, ...g.sections.flatMap((s) => [`### ${s.heading}`, ...s.blocks.map(block)])].join('\n\n')

const tutorial = (t: Tutorial): string =>
  [
    `### ${t.title}`,
    `_${t.summary} About ${t.minutes} minutes._`,
    t.steps.map((s, i) => `${i + 1}. **${s.title}.** ${s.text}`).join('\n')
  ].join('\n\n')

/**
 * The user guide as Markdown: the same text as the Help screen, for
 * printing or putting on a website. Written to docs/USER_GUIDE.md.
 */
export function userGuideMarkdown(): string {
  const contents = [
    '- [Tutorials](#tutorials)',
    ...CATEGORIES.flatMap((c) => GUIDES.filter((g) => g.category === c.id).map((g) => `- [${g.title}](#${slug(g.title)})`))
  ]
  return (
    [
      '# Levora user guide',
      '<!-- Generated from src/shared/help/content.ts by `npm run docs`. Edit that file, not this one. -->',
      'Levora is a virtual worship drummer and band. This guide is also in the app: press F1 or choose Help.',
      '## Contents',
      contents.join('\n'),
      '## Tutorials',
      ...TUTORIALS.map(tutorial),
      ...CATEGORIES.flatMap((c) => GUIDES.filter((g) => g.category === c.id).map(guide))
    ].join('\n\n') + '\n'
  )
}
