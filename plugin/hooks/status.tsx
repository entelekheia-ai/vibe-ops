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
  { shape: 'report-1' },
)
const openGroups = atom({ plugin: 'vibe-ops', key: 'open' } as const, [] as string[], { shape: 'open-1' })

let cwd = ''
let running = false
let pending = false

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const warnCount = (r: Report) => r.groups.filter(g => g.level === 'warn').reduce((n, g) => n + g.count, 0)
const openPane = ($: EngineInterface, focus = false) =>
  $.ui.open({ id: PANE, title: TITLE, closeOnEscape: true, ...(focus ? { focus: true as const } : {}) })

function statusLine($: EngineInterface, r: Report) {
  if (r.status === 'error') return $.ui.status('vibe-ops: error')
  if (r.status !== 'done') return $.ui.status(undefined)
  $.ui.status(r.failed ? `vibe-ops: ${plural(r.failed, 'failure')}` : `vibe-ops: ok · ${plural(warnCount(r), 'warning')}`)
}

/**
 * Reads the text `vibe-ops hook check-global` hands the model: an opening line, the gate's
 * `N checks, M failed[, K skipped]` summary, then one line per failure (`FAIL  [check] evidence`) and,
 * per warning check, either one line or `WARN  [check] ×N — …` followed by indented examples.
 */
export function parseHookText(text: string, source: Report['source'], at: string): Report {
  const lines = text.split('\n')
  const summary = lines.find(l => /^\d+ checks, \d+ failed/.test(l.trim()))?.trim()
  const failed = Number(summary?.match(/(\d+) failed/)?.[1] ?? 0)
  const groups: Group[] = []
  const findings: Finding[] = []
  const groupFor = (level: string, check: string) => {
    const found = groups.find(g => g.check === check && g.level === level)
    if (found) return found
    const made: Group = { level, check, count: 0, examples: [] }
    groups.push(made)
    return made
  }
  const add = (g: Group, example: string) => {
    g.examples.push(example)
    const file = example.match(/^([^\s:]+\.\w+)(?::\d+)?:\s/)?.[1]
    findings.push({ level: g.level, check: g.check, evidence: example, file })
  }
  for (const line of lines) {
    const head = line.match(/^([A-Z]+)\s+\[([^\]]+)\](?:\s+×(\d+))?\s*(.*)$/)
    if (head) {
      const g = groupFor((head[1] ?? 'WARN').toLowerCase(), head[2] ?? '?')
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
  return text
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
    const done = await update($, report, () => parseHookText(text, 'run', new Date().toLocaleTimeString()))
    statusLine($, done)
    // First result of the session: show the pane. A headless session has no surface to place it on,
    // and that is not an error worth a line in the log.
    if (before.status === 'idle') openPane($).catch(() => undefined)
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
    await $.command.register({ name: COMMAND, description: 'Open the vibe-ops check pane and run the gate again' })
    void runCheck($)
    return next(e)
  })

  on('command.run', { command: COMMAND }, async $ => {
    await openPane($, true)
    void runCheck($)
    return {}
  })

  // The plugin's Stop hook already ran the gate: reuse its text. Only when that text did not arrive
  // (another host, the hook off) does the module run it, so a turn's end costs one run, not two.
  on('classic.Stop', async ($, e, next) => {
    const result = await next(e)
    const text = result.additionalContext?.find(t => t.startsWith(HOOK_PREFIX))
    if (text) {
      statusLine($, await update($, report, () => parseHookText(text, 'stop-hook', new Date().toLocaleTimeString())))
    } else if (!running && (await read($, report)).status !== 'ungoverned' && !e.stop_hook_active) {
      void runCheck($)
    }
    return result
  })

  // Under an Edit/Write row: what the gate found in that file at its last run.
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
        {hits.slice(0, 3).map(f => (
          <Text color={f.level === 'warn' ? 'yellow' : 'red'} wrap="truncate-end">
            {'  '}{f.level === 'warn' ? '⚠' : '✕'} vibe-ops {f.check}: {withoutFile(f)}
          </Text>
        ))}
        {hits.length > 3 && <Text dimColor>{'  '}+{hits.length - 3} more in the vibe-ops pane</Text>}
      </Box>
    )
  })

  // Only when something is wrong; the status line carries the calm state.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const r = await read($, report)
    if (!r.failed && r.status !== 'error') return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const head = r.status === 'error' ? '✕ vibe-ops: error' : `✕ vibe-ops: ${plural(r.failed, 'failure')}`
    const failing = r.groups.filter(g => g.level !== 'warn').map(g => g.check).join(', ')
    return (
      <Box flexDirection="row" columnGap="sm">
        <Text bold color="red">{head}</Text>
        <Text dimColor wrap="truncate-end">{r.status === 'error' ? r.error : failing}</Text>
        <Button label="open" hotkey="1" plain onPress={() => void openPane($, true)} />
        <Button label="run" hotkey="2" plain onPress={() => void runCheck($)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const r = await read($, report)
    const open = await read($, openGroups)
    const warns = warnCount(r)
    const source = r.source === 'stop-hook' ? 'end-of-turn hook' : r.source === 'run' ? 'run from this pane' : ''
    const ordered = [...r.groups].sort((a, b) => Number(a.level === 'warn') - Number(b.level === 'warn'))
    const color = r.status === 'error' || r.failed ? 'red' : r.status === 'running' ? 'yellow' : r.status === 'done' ? 'green' : undefined
    const head =
      r.status === 'running' ? '● running…'
      : r.status === 'error' ? '✕ error'
      : r.status === 'ungoverned' ? 'Not governed'
      : r.status === 'idle' ? 'Not run yet'
      : r.failed ? `✕ ${plural(r.failed, 'failure')}` : '✓ ok'

    return (
      <Box flexDirection="column" rowGap="sm">
        <Box flexDirection="column">
          <Box flexDirection="row" columnGap="sm">
            <Text bold color={color}>{head}</Text>
            {r.status === 'done' && <Text dimColor>{plural(warns, 'warning')}</Text>}
          </Box>
          {r.summary && <Text dimColor wrap="truncate-end">{r.summary}</Text>}
          <Text dimColor wrap="truncate-end">{[r.at, source].filter(Boolean).join(' · ')}</Text>
        </Box>
        <Button label="Run again" hotkey="r" plain onPress={() => void runCheck($)} />
        {r.status === 'error' && <Text color="red" wrap="wrap">{r.error}</Text>}
        {r.status === 'ungoverned' && (
          <Text dimColor wrap="wrap">
            vibe-ops check-global reported nothing: this repository declares no vibeops.config of its own, or the CLI could not load its check module.
          </Text>
        )}
        {r.status === 'done' && r.groups.length === 0 && <Text color="green">No findings.</Text>}
        <Box flexDirection="column">
          {ordered.map(g => {
            const isOpen = open.includes(g.check)
            const shown = isOpen ? g.examples : g.examples.slice(0, 1)
            const more = g.count - g.examples.length
            return (
              <Box flexDirection="column">
                <Button
                  key={'group-' + g.check}
                  plain
                  onPress={() => void update($, openGroups, list => (isOpen ? list.filter(c => c !== g.check) : [...list, g.check]))}
                >
                  <Text bold color={g.level === 'warn' ? 'yellow' : 'red'}>
                    {isOpen ? '▾' : '▸'} {g.check}
                  </Text>
                  <Text dimColor> ×{g.count}</Text>
                </Button>
                {shown.map(x => (
                  <Text dimColor wrap={isOpen ? 'wrap' : 'truncate-end'}>  {x}</Text>
                ))}
                {isOpen && more > 0 && <Text dimColor>  +{more} more — run `vibe-ops check` for the full list</Text>}
              </Box>
            )
          })}
        </Box>
      </Box>
    )
  })
}
