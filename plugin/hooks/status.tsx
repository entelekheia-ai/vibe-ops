// The status module: a pane, a status line entry, a band above the prompt and a note under Edit/Write
// rows, all showing what `vibe-ops check` found in the session's repository.
//
// ONE RUN, ONE FORMAT, ONE GUARD. Everything here reads the text `vibe-ops hook check-global` writes —
// the plugin's own Stop hook. At the end of a turn that hook has already run, so its output is reused
// rather than the gate run again; at session start, on the command and on "Run again" the module runs
// the same hook itself, with the same payload shape. (The reading taken at session start can overlap
// the first turn's Stop: that is the one time two runs coincide.) That keeps the hook's guard as the only guard: a
// repository with no vibeops.config of its own gets no output from it, and the module stays silent there
// too, rather than reporting a gate nobody asked for in every repository the plugin is installed in.
//
// NO RUN AFTER EACH EDIT. The hook runs once per turn because a file is broken while it is being written
// and a sweep costs seconds; the module follows the same reasoning instead of re-checking per tool call.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Finding, Group, Report } from '../types'

const PANE = 'vibe-ops-status'
const TITLE = 'vibe-ops'
const COMMAND = 'vibe-ops-status'
const HOOK_PREFIX = 'Hook: vibe-ops check'
const INSTALL = 'npm i -g @entelekheia/vibe-ops-cli'
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

const report = atom(
  { plugin: 'vibe-ops', key: 'report' } as const,
  { status: 'idle', failed: 0, groups: [], findings: [] } as Report,
  { shape: 'report-2' },
)
// Groups the person opened, by `groupKey`: a check that both failed and warned is two of them.
const openGroups = atom({ plugin: 'vibe-ops', key: 'open' } as const, [] as string[], { shape: 'open-2' })

let cwd = ''
let running = false
let pending = false

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const joined = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')
const groupKey = (g: Group) => `${g.level}/${g.check}`
const isWarning = (x: { level: string }) => x.level === 'warn'
const warnCount = (r: Report) => r.groups.filter(isWarning).reduce((n, g) => n + g.count, 0)
const clock = () => {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

/** Opens the pane at the person's request, and says so when it cannot. */
async function openPane($: EngineInterface) {
  try {
    await $.ui.open({ id: PANE, title: TITLE, closeOnEscape: true, focus: true })
  } catch {
    $.ui.toast('The vibe-ops pane could not be opened.')
  }
}

/** Claude Code writes the plugin's name before the entry. */
function statusLine($: EngineInterface, r: Report) {
  if (r.status === 'error') return $.ui.status('no answer')
  if (r.status !== 'done') return $.ui.status(undefined)
  $.ui.status(r.failed ? `${plural(r.failed, 'failed check')}` : `ok · ${plural(warnCount(r), 'warning')}`)
}

/** One line, cut, without control, bidirectional or invisible characters: what the gate prints quotes files. */
function clean(value: string, max = 400): string {
  const letters = [...value.replace(/[\p{C}\p{Zl}\p{Zp}\p{DI}\s]+/gu, ' ').trim()]
  return letters.length > max ? `${letters.slice(0, max - 1).join('')}…` : letters.join('')
}

/**
 * Reads the text `vibe-ops hook check-global` hands the model: an opening line, the gate's
 * `N checks, M failed[, K skipped]` summary, then one line per failure (`FAIL  [check] evidence`) and,
 * per warning check, either one line or `WARN  [check] ×N — …` followed by indented examples.
 *
 * A text without the summary is not an answer: it reads as an error, never as a gate with nothing to say.
 */
export function parseHookText(text: string, source: Report['source'], at: string): Report {
  const lines = text.split('\n')
  const summary = lines.find(l => /^\d+ checks, \d+ failed/.test(l.trim()))?.trim()
  if (!summary) {
    return { status: 'error', failed: 0, groups: [], findings: [], at, error: 'The gate ran and its answer could not be read: the line that counts the checks is missing.' }
  }
  const failed = Number(summary.match(/(\d+) failed/)?.[1] ?? 0)
  const groups: Group[] = []
  const findings: Finding[] = []
  const groupFor = (level: string, check: string) => {
    const found = groups.find(g => g.check === check && g.level === level)
    if (found) return found
    const made: Group = { level, check, count: 0, examples: [] }
    groups.push(made)
    return made
  }
  const add = (g: Group, raw: string) => {
    const example = clean(raw)
    g.examples.push(example)
    const file = example.match(/^([^\s:]+\.\w+)(?::\d+)?:\s/)?.[1]
    findings.push({ level: g.level, check: g.check, evidence: example, file })
  }
  for (const line of lines) {
    const head = line.match(/^([A-Z]+)\s+\[([^\]]+)\](?:\s+×(\d+))?\s*(.*)$/)
    if (head) {
      const g = groupFor((head[1] ?? 'WARN').toLowerCase(), clean(head[2] ?? '?', 80))
      const rest = (head[4] ?? '').trim()
      if (head[3]) {
        g.count += Number(head[3])
      } else {
        g.count += 1
        if (rest) add(g, rest)
      }
    } else if (/^\s{4,}\S/.test(line)) {
      const g = groups.at(-1)
      if (g) add(g, line.trim())
    }
  }
  return { status: 'done', source, summary, failed, groups, findings, at }
}

/** What `$.process.run` reports when the command itself could not start, in words a person can act on. */
export function describeFailure(err: unknown): string {
  const text = String(err)
  if (/ENOENT|not found|No such file/i.test(text)) return `vibe-ops was not found on PATH. Install the CLI: ${INSTALL}`
  return clean(text)
}

async function runCheck($: EngineInterface) {
  if (running) {
    pending = true
    return
  }
  running = true
  const before = await read($, report)
  await update($, report, r => ({ ...r, status: 'running' as const }))
  try {
    const ran = await $.process.run(['vibe-ops', 'hook', 'check-global'], {
      cwd: cwd || undefined,
      stdin: JSON.stringify({ cwd: cwd || undefined, hook_event_name: 'Stop' }),
      timeoutMs: 120_000,
    })
    if (ran.exitCode === 127) throw new Error(describeFailure('not found'))
    const out = ran.stdout.trim()
    if (out === '') {
      // The hook's own guard: no vibeops.config here, so no gate — or a CLI that could not load its
      // `check` module, which the hook does not report either. Either way there is nothing to show.
      const quiet = await update($, report, () => ({ status: 'ungoverned' as const, failed: 0, groups: [], findings: [] }))
      statusLine($, quiet)
      return
    }
    let text: string
    try {
      text = (JSON.parse(out) as { hookSpecificOutput?: { additionalContext?: string } }).hookSpecificOutput?.additionalContext ?? ''
    } catch {
      throw new Error(ran.stderr.trim().slice(0, 400) || `unexpected output from vibe-ops hook check-global: ${out.slice(0, 200)}`)
    }
    const done = await update($, report, () => parseHookText(text, 'run', clock()))
    statusLine($, done)
    // First result of the session: show the pane, unasked, once, and only in a repository that has a gate.
    // A headless session has no surface to place it on, and that is not an error worth a line in the log.
    if (before.status === 'idle') $.ui.open({ id: PANE, title: TITLE, closeOnEscape: true }).catch(() => undefined)
  } catch (err) {
    statusLine($, await update($, report, r => ({ ...r, status: 'error' as const, error: describeFailure(err) })))
  } finally {
    running = false
    if (pending) {
      pending = false
      void runCheck($)
    }
  }
}

// ── What each state means: the pane, the band and the note ask here ─────────

type Color = 'success' | 'suggestion' | 'warning' | 'error' | 'inactive'
type Look = { glyph: string; color: Color; words: string }

/** The gate's state in words. A run in progress decides before the previous result does. */
function look(r: Report): Look {
  switch (r.status) {
    case 'running':
      return { glyph: '●', color: 'suggestion', words: 'Checking…' }
    case 'error':
      return { glyph: '?', color: 'warning', words: 'The gate did not answer' }
    case 'ungoverned':
      return { glyph: '○', color: 'inactive', words: 'No gate in this repository' }
    case 'idle':
      return { glyph: '○', color: 'inactive', words: 'Not checked yet in this conversation' }
    case 'done':
      return r.failed > 0
        ? { glyph: '✕', color: 'error', words: plural(r.failed, 'failed check') }
        : { glyph: '✓', color: 'success', words: 'Nothing failed' }
  }
}
/** A level this version does not know is neutral, under its own word. */
const lookOf = (level: string): { glyph: string; color: Color; title: string } =>
  level === 'fail' ? { glyph: '✕', color: 'error', title: 'Failed' }
  : level === 'warn' ? { glyph: '!', color: 'warning', title: 'Warnings' }
  : { glyph: '·', color: 'inactive', title: level }

type Ui = ReturnType<EngineInterface['ui']['resolve']>
type Site = { ui: Ui; isApp: boolean }
const small = (site: Site) => (site.isApp ? ({ size: 'footnote' } as const) : {})

/** One check: its first example, all of them once opened. A failure is read to be fixed, so it wraps. */
function groupRow(site: Site, g: Group, isOpen: boolean, flip: () => Promise<unknown>) {
  const { Box, Text, Button } = site.ui
  const { glyph, color } = lookOf(g.level)
  const shown = isOpen ? g.examples : g.examples.slice(0, 1)
  const unlisted = g.count - g.examples.length
  const isFull = isOpen || !isWarning(g)
  return (
    <Box key={groupKey(g)} flexDirection="row" columnGap={1} alignItems="flex-start">
      <Box flexShrink={0}><Text color={color}>{glyph}</Text></Box>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Box flexDirection="row" columnGap={1} justifyContent="space-between">
          <Box flexShrink={1} minWidth={0}><Text wrap="truncate-end" maxLines={1}>{g.check}</Text></Box>
          {g.count > 1 && (
            <Box flexShrink={0}>
              {g.examples.length > 1 ? (
                <Button key={`group-${groupKey(g)}`} label={isOpen ? 'Hide' : `Show ${g.count > g.examples.length ? `${g.examples.length} of ${g.count}` : `all ${g.count}`}`} plain dimColor onPress={async () => void (await flip())} />
              ) : (
                <Text dimColor tabular {...small(site)}>×{g.count}</Text>
              )}
            </Box>
          )}
        </Box>
        {shown.map((x, i) => (
          <Text key={`example-${i}`} dimColor wrap={isFull ? 'wrap' : 'truncate-end'} maxLines={isFull ? 4 : 1} {...small(site)}>{x}</Text>
        ))}
        {isOpen && unlisted > 0 && <Text dimColor {...small(site)}>{unlisted} more: run `vibe-ops check` for the full list</Text>}
      </Box>
    </Box>
  )
}

function statusPane(site: Site, r: Report, open: string[], acts: { again: () => Promise<unknown>; flip: (key: string) => () => Promise<unknown> }) {
  const { Box, Text, Button } = site.ui
  const { glyph, color, words } = look(r)
  const hasResult = r.summary !== undefined && r.status !== 'ungoverned' && r.status !== 'idle'
  const levels = ['fail', 'warn', ...new Set(r.groups.map(g => g.level).filter(l => l !== 'fail' && l !== 'warn'))]
  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="column">
        <Box flexDirection="row" columnGap={1} alignItems="center" justifyContent="space-between">
          <Box flexShrink={1} minWidth={0}>
            <Text weight="semibold" {...(site.isApp ? { size: 'heading' as const } : {})}><Text color={color}>{glyph}</Text> {words}</Text>
          </Box>
          {r.status !== 'running' && (
            <Box flexShrink={0}><Button key="again" label={r.status === 'idle' ? 'Check now' : 'Check again'} hotkey="r" plain onPress={() => void acts.again()} /></Box>
          )}
        </Box>
        {hasResult && (
          <Text dimColor tabular wrap="truncate-end" maxLines={1} {...small(site)}>
            {r.status === 'done' ? joined(r.at, r.summary) : `before this: ${joined(r.at, r.summary)}`}
          </Text>
        )}
      </Box>
      {r.status === 'error' && <Text wrap="wrap">{r.error}</Text>}
      {r.status === 'ungoverned' && (
        <Text dimColor wrap="wrap">It declares no vibeops.config of its own, or the CLI could not load its check module. /vibe-ops:setup harness adds a gate.</Text>
      )}
      {hasResult && levels.map(level => {
        const groups = r.groups.filter(g => g.level === level)
        if (groups.length === 0) return null
        const { title, color: tint } = lookOf(level)
        return (
          <Box key={`section-${level}`} flexDirection="column" rowGap={site.isApp ? 0.5 : 0}>
            <Text weight="semibold" color={level === 'fail' ? tint : undefined} {...small(site)}>{title} · {plural(groups.length, 'check')}</Text>
            {groups.map(g => groupRow(site, g, open.includes(groupKey(g)), acts.flip(groupKey(g))))}
          </Box>
        )
      })}
    </Box>
  )
}

/** The minimized pane: the state and one figure. Presses may not reach it. */
function statusWidget({ ui }: Site, r: Report) {
  const { Box, Text } = ui
  const { glyph, color, words } = look(r)
  const warnings = r.status === 'done' ? warnCount(r) : 0
  return (
    <Box flexDirection="row" columnGap={1} alignItems="center">
      <Text color={color}>{glyph}</Text>
      <Box flexDirection="column" flexShrink={1} minWidth={0}>
        <Text weight="semibold" wrap="truncate-end" maxLines={1}>{words}</Text>
        {warnings > 0 && <Text dimColor size="footnote">{plural(warnings, 'warning')}</Text>}
      </Box>
    </Box>
  )
}

/** A finding's evidence without the `path[:line]: ` it opens with, for a note already under that file. */
function withoutFile(f: Finding): string {
  if (!f.file || !f.evidence.startsWith(f.file)) return f.evidence
  return f.evidence.slice(f.file.length).replace(/^(:\d+)?:\s*/, '')
}

function filePathOf(input: unknown): string | undefined {
  if (!input || typeof input !== 'object') return undefined
  const o = input as Record<string, unknown>
  const p = o.file_path ?? o.notebook_path
  return typeof p === 'string' ? p : undefined
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    cwd = await $.session.cwd()
    await $.command.register({ name: COMMAND, description: 'Open the vibe-ops pane, what the gate found here, and run it again', immediate: true })
    void runCheck($)
    return next(e)
  })

  on('command.run', { command: COMMAND }, async $ => {
    await openPane($)
    void runCheck($)
    return {}
  })

  // The plugin's Stop hook already ran the gate: reuse its text. Only when that text did not arrive
  // (another host, the hook off) does the module run it, so a turn's end costs one run, not two.
  on('classic.Stop', async ($, e, next) => {
    const result = await next(e)
    const text = result.additionalContext?.find(t => t.startsWith(HOOK_PREFIX))
    if (text) {
      statusLine($, await update($, report, () => parseHookText(text, 'stop-hook', clock())))
    } else if (!running && (await read($, report)).status !== 'ungoverned' && !e.stop_hook_active) {
      void runCheck($)
    }
    return result
  })

  // Under an Edit/Write row: what the gate found in that file at its last run, which may be older than the edit.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const props = e.props as { tool: string; input: unknown; isRunning: boolean }
    if (!EDIT_TOOLS.has(props.tool) || props.isRunning) return next(e)
    const path = filePathOf(props.input)
    if (!path) return next(e)
    const r = await read($, report)
    // A finding's file is relative to the repository root, which the session's cwd need not be.
    const hits = r.findings.filter(f => f.file !== undefined && (path === f.file || path.endsWith('/' + f.file)))
    if (hits.length === 0) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const row = await next(e)
    const card = e.surface === 'mobile' ? { borderStyle: 'round' as const } : {}
    return (
      <Box flexDirection="column" {...card}>
        {row}
        {hits.slice(0, 3).map(f => {
          const { glyph, color } = lookOf(f.level)
          return (
            <Text wrap="truncate-end" maxLines={1}>
              {'  '}<Text color={color}>{glyph}</Text> <Text dimColor>vibe-ops, last check:</Text> {f.check}: {withoutFile(f)}
            </Text>
          )
        })}
        {hits.length > 3 && <Text dimColor>{'  '}{hits.length - 3} more in the vibe-ops pane</Text>}
      </Box>
    )
  }).catch((_, e, next) => next(e))

  // Only when something is wrong; the status line carries the calm state.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const r = await read($, report)
    if (e.props.hasSurvey || (r.status !== 'error' && !(r.status === 'done' && r.failed > 0))) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const { glyph, color, words } = look(r)
    const failing = r.groups.filter(g => !isWarning(g)).map(g => g.check).join(', ')
    return (
      <Box flexDirection="row" columnGap={1} alignItems="center">
        <Box flexShrink={0}><Text color={color}>{glyph} vibe-ops: {words}</Text></Box>
        <Box flexShrink={1} minWidth={0}><Text dimColor wrap="truncate-end" maxLines={1}>{r.status === 'error' ? r.error : failing}</Text></Box>
        <Box flexShrink={0} flexDirection="row" columnGap={1}>
          <Button key="open" label="Open checks" plain onPress={() => openPane($)} />
          <Button key="again" label="Check again" plain dimColor onPress={() => void runCheck($)} />
        </Box>
      </Box>
    )
  }).catch((_, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const site: Site = { ui: $.ui.resolve(e), isApp: e.surface !== 'terminal' }
    const r = await read($, report)
    if (e.props.placement === 'widget') return statusWidget(site, r)
    return statusPane(site, r, await read($, openGroups), {
      again: () => runCheck($),
      flip: key => () => update($, openGroups, list => (list.includes(key) ? list.filter(k => k !== key) : [...list, key])),
    })
  }).catch(async ($, e) => {
    // An older Claude Code refuses a tree holding a prop it does not know: the same facts, without them.
    const { Box, Text } = $.ui.resolve(e)
    const r = await read($, report)
    return (
      <Box flexDirection="column">
        <Text>{joined(look(r).words, r.summary)}</Text>
        {r.error && <Text>{r.error}</Text>}
        {r.groups.map(g => <Text>{lookOf(g.level).glyph} {g.check} ×{g.count}: {g.examples[0]}</Text>)}
      </Box>
    )
  })
}
