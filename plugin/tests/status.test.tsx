import { expect, test } from 'claude-code/testing'

import { describeFailure, parseHookText } from '../hooks/status'

// Captured from `vibe-ops hook check-global` run on this repository: the format the parser follows.
const WARNINGS = [
  'Hook: vibe-ops check — findings below. It has already run; do not run it again to confirm.',
  '82 checks, 0 failed, 11 skipped',
  'WARN  [template-version-plan] project/plans/008-quiet-and-audit-the-plan-progress-nudge.md: declares plan@0.1, template is plan@3 — Status: In Progress',
  'WARN  [skill-description-budget] plugin/skills/setup/SKILL.md: description is 847 characters, over the 600-character budget it shares with every installed skill',
  'WARN  [package-manifest] ×2 — run `vibe-ops check` for the full list; e.g.',
  '        cli/packages/governance-base/package.json: "files" entry "scaffold" ships scaffold/AGENTS.md — agent instructions reach every installer',
  '        cli/packages/governance-instructions/package.json: "files" entry "scaffold" ships scaffold/root/CLAUDE.md — agent instructions reach every installer',
  'WARN  [ts-build-config] cli/packages/governance-base/scaffold/tsconfig.base.json: sourceMap is true and the output scaffold/dist/ is published',
].join('\n')

// A failure is listed whole, one line each; a warning check with more examples than shown keeps its count.
const FAILURES = [
  'Hook: vibe-ops check — findings below. It has already run; do not run it again to confirm.',
  '30 checks, 1 failed',
  'FAIL  [budget] AGENTS.md: 212 lines, over the 150-line budget',
  'FAIL  [budget] plugin/AGENTS.md: 160 lines, over the 150-line budget',
  'WARN  [template-version-adr] ×5 — run `vibe-ops check` for the full list; e.g.',
  '        project/adr/0001-a.md: declares adr@1, template is adr@2',
  '        project/adr/0002-b.md: declares adr@1, template is adr@2',
].join('\n')

const GREEN = [
  'Hook: vibe-ops check — ok, nothing failed. It has already run this turn; do not run it again. Output nothing about this — do not mention it, do not acknowledge it, end the turn as you otherwise would.',
  '82 checks, 0 failed',
].join('\n')

// The run starts unawaited at session start, as it does in a session: let it land before reading.
declare const setTimeout: (run: () => void, ms: number) => unknown
const settle = () => new Promise<void>(resolve => setTimeout(resolve, 20))

const PANE = {
  plugin: 'vibe-ops',
  component: 'Pane',
  requestId: 'vibe-ops-status',
  props: {
    title: 'vibe-ops',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

test('reads the grouped warnings check-global prints today', () => {
  const r = parseHookText(WARNINGS, 'stop-hook', 'now')
  expect(r.summary).toBe('82 checks, 0 failed, 11 skipped')
  expect(r.failed).toBe(0)
  expect(r.groups.map(g => [g.check, g.level, g.count, g.examples.length])).toEqual([
    ['template-version-plan', 'warn', 1, 1],
    ['skill-description-budget', 'warn', 1, 1],
    ['package-manifest', 'warn', 2, 2],
    ['ts-build-config', 'warn', 1, 1],
  ])
  expect(r.findings.find(f => f.check === 'skill-description-budget')?.file).toBe('plugin/skills/setup/SKILL.md')
})

test('merges failures of one check and keeps a grouped count past its examples', () => {
  const r = parseHookText(FAILURES, 'run', 'now')
  expect(r.failed).toBe(1)
  expect(r.groups.map(g => [g.check, g.level, g.count, g.examples.length])).toEqual([
    ['budget', 'fail', 2, 2],
    ['template-version-adr', 'warn', 5, 2],
  ])
  expect(r.findings.filter(f => f.file === 'AGENTS.md').length).toBe(1)
})

test('a green run has no groups', () => {
  const r = parseHookText(GREEN, 'stop-hook', 'now')
  expect(r.failed).toBe(0)
  expect(r.groups).toEqual([])
  expect(r.summary).toBe('82 checks, 0 failed')
})

test('a missing vibe-ops reads as an install instruction', () => {
  expect(describeFailure(new Error('spawn vibe-ops ENOENT'))).toContain('npm i -g @entelekheia/vibe-ops-cli')
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the pane shows findings from a run, on ${surface}`, async ($, on) => {
    on('command.register', () => ({ value: { command: 'vibe-ops-status' } }))
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('ui.status', () => ({ value: undefined }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('session.cwd', () => ({ value: '/repo' }))
    on('process.run', () => ({
      value: {
        exitCode: 0,
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
        stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: FAILURES } }),
      },
    }))

    await $.session.start({ cwd: '/repo', surface, isInteractive: true })
    await settle()
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /failed check/ }))?.text).toBe('✕ 1 failed check')
    expect((await ui.find({ type: 'Text', text: /^budget$/ }))?.text).toBe('budget')
    expect((await ui.find({ type: 'Text', text: /^Failed/ }))?.text).toBe('Failed · 1 check')
    await ui.unmount()
  })

  test(`a repository the hook stays silent in reads as not governed, on ${surface}`, async ($, on) => {
    on('command.register', () => ({ value: { command: 'vibe-ops-status' } }))
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('ui.status', () => ({ value: undefined }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('session.cwd', () => ({ value: '/repo' }))
    on('process.run', () => ({ value: { exitCode: 0, stderr: '', stdout: '', isStdoutTruncated: false, isStderrTruncated: false } }))

    await $.session.start({ cwd: '/elsewhere', surface, isInteractive: true })
    await settle()
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /No gate/ }))?.text).toBe('○ No gate in this repository')
    await ui.unmount()
  })

  test(`no vibe-ops on PATH shows how to install it, on ${surface}`, async ($, on) => {
    on('command.register', () => ({ value: { command: 'vibe-ops-status' } }))
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('ui.status', () => ({ value: undefined }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('session.cwd', () => ({ value: '/repo' }))
    on('process.run', () => ({
      value: { exitCode: 127, stdout: '', stderr: 'vibe-ops: command not found', isStdoutTruncated: false, isStderrTruncated: false },
    }))

    await $.session.start({ cwd: '/repo', surface, isInteractive: true })
    await settle()
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /not found on PATH/ }))?.text).toContain('npm i -g @entelekheia/vibe-ops-cli')
    await ui.unmount()
  })
}

test('at Stop it reads the hook output it is handed and runs nothing more', async ($, on) => {
  let runs = 0
  on('command.register', () => ({ value: { command: 'vibe-ops-status' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('process.run', () => {
    runs += 1
    return {
      value: {
        exitCode: 0,
        stderr: '',
        stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: GREEN } }),
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })
  // Beneath the module: the plugin's own check-global command hook, as Claude Code folds it into the result.
  on('classic.Stop', () => ({ additionalContext: [FAILURES] }))

  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settle()
  expect(runs).toBe(1)
  await $.classic.Stop({ stop_hook_active: false })
  await settle()

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /failed check/ }))?.text).toBe('✕ 1 failed check')
  expect(runs).toBe(1)
  await ui.unmount()
})

test('a Stop with no hook output runs the hook, unless the repository is not governed', async ($, on) => {
  let runs = 0
  let stdout = ''
  on('command.register', () => ({ value: { command: 'vibe-ops-status' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('process.run', () => {
    runs += 1
    return { value: { exitCode: 0, stderr: '', stdout, isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('classic.Stop', () => ({}))

  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await settle()
  expect(runs).toBe(1)
  await $.classic.Stop({ stop_hook_active: false })
  await settle()
  expect(runs).toBe(1)

  // Once a run has spoken, a silent Stop (the hook off, another host) is made up by a run of its own.
  stdout = JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: GREEN } })
  await $.command.run({
    command: 'vibe-ops-status',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  await settle()
  expect(runs).toBe(2)
  await $.classic.Stop({ stop_hook_active: false })
  await settle()
  expect(runs).toBe(3)
})

// --- What the pane, the band and the note say, by state. ---

function engine(on: any, first: string) {
  const seen = { text: first, runs: 0, toasts: [] as string[], commands: [] as any[], hold: undefined as Promise<void> | undefined }
  on('command.register', (_: unknown, e: any) => (seen.commands.push(e), { value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_: unknown, e: any) => (seen.toasts.push(e.text), { value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('process.run', async () => {
    seen.runs += 1
    await seen.hold
    return { value: { exitCode: 0, stderr: '', isStdoutTruncated: false, isStderrTruncated: false, stdout: JSON.stringify({ hookSpecificOutput: { additionalContext: seen.text } }) } }
  })
  return seen
}
async function begin($: any) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await settle()
}
const mount = ($: any, surface = 'terminal', placement = 'dock') => $.ui.mount({ ...PANE, props: { ...PANE.props, placement }, surface })
const mountBand = ($: any, props = {}) => $.ui.mount({ plugin: 'vibe-ops', component: 'AbovePrompt', props, surface: 'terminal' })
async function words(ui: any): Promise<string[]> {
  return [...(await ui.findAll({ type: 'Text' })).map((t: any) => String(t.text ?? '')), ...(await ui.findAll({ type: 'Button' })).map((b: any) => String(b.props?.label ?? ''))]
}

test('an answer without its summary is not ok: the pane and the band say it could not be read', async ($, on) => {
  engine(on, 'Hook: vibe-ops check — something else entirely')
  await begin($)
  const ui = await mount($)
  const all = await words(ui)
  expect(all).toContain('? The gate did not answer')
  expect(all.some(t => t.includes('Nothing failed'))).toBe(false)
  await ui.unmount()
  const band = await mountBand($)
  expect(await words(band)).toContain('? vibe-ops: The gate did not answer')
  await band.unmount()
})

test('while it checks again the previous findings stay, marked as previous, and the failure is not the state', async ($, on) => {
  const seen = engine(on, FAILURES)
  await begin($)
  let free = () => {}
  seen.hold = new Promise<void>(resolve => (free = resolve))
  const ui = await mount($)
  await ui.press({ key: 'again' })
  await settle()
  const all = await words(ui)
  expect(all).toContain('● Checking…')
  expect(all.some(t => /^before this: \d\d:\d\d · 30 checks, 1 failed/.test(t))).toBe(true)
  expect(all).toContain('budget')
  const band = await mountBand($)
  expect((await words(band)).length).toBe(0)
  await band.unmount()
  free()
  await settle()
  expect(await words(ui)).toContain('✕ 1 failed check')
  await ui.unmount()
})

test('a check that failed and warned is two rows, each opened alone', async ($, on) => {
  engine(on, [
    'Hook: vibe-ops check — findings below.',
    '30 checks, 1 failed',
    'FAIL  [budget] A.md: over',
    'FAIL  [budget] B.md: over',
    'WARN  [budget] C.md: close',
    'WARN  [budget] D.md: close',
  ].join('\n'))
  await begin($)
  const ui = await mount($)
  expect((await words(ui)).filter(t => t === 'budget').length).toBe(2)
  await ui.press({ key: 'group-warn/budget' })
  const all = await words(ui)
  expect(all).toContain('D.md: close')
  expect(all).not.toContain('B.md: over')
  await ui.unmount()
})

test('a green run has no band, takes no digit key anywhere, and a survey keeps the band', async ($, on) => {
  const seen = engine(on, GREEN)
  await begin($)
  let band = await mountBand($)
  expect((await words(band)).length).toBe(0)
  await band.unmount()
  expect(await words(await mount($, 'desktop', 'widget'))).toEqual(['✓', 'Nothing failed'])
  seen.text = FAILURES
  await $.command.run({ command: 'vibe-ops-status', args: '' } as never)
  await settle()
  band = await mountBand($)
  expect(await words(band)).toEqual(['✕ vibe-ops: 1 failed check', 'budget', 'Open checks', 'Check again'])
  expect((await band.findAll({ type: 'Button' })).every((b: any) => b.props.hotkey === undefined)).toBe(true)
  await band.unmount()
  band = await mountBand($, { hasSurvey: true })
  expect((await words(band)).length).toBe(0)
  await band.unmount()
  expect(seen.commands.every(c => c.immediate === true)).toBe(true)
})
