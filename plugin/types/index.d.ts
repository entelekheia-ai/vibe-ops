// The state contract of the status module (hooks/status.tsx): what it keeps in `$.state` under this
// plugin's name, so `claude plugin validate` can hold every key the module names to it.

export type Finding = { level: string; check: string; evidence: string; file?: string }
export type Group = { level: string; check: string; count: number; examples: string[] }
export type Report = {
  /**
   * `ungoverned`: the repository declares no vibeops.config of its own, so `vibe-ops hook check-global`
   * stays silent and so does the module. `error`: the run itself failed (no `vibe-ops` on PATH, a crash).
   */
  status: 'idle' | 'running' | 'done' | 'ungoverned' | 'error'
  /** `stop-hook`: read from the plugin's own Stop hook output; `run`: the module ran the hook itself. */
  source?: 'stop-hook' | 'run'
  /** The gate's own `N checks, M failed[, K skipped]` line. */
  summary?: string
  /** How many checks failed, read from the summary line. */
  failed: number
  groups: Group[]
  findings: Finding[]
  error?: string
  at?: string
}

declare module 'claude-code' {
  interface PluginState {
    'vibe-ops': { report: Shaped<Report>; open: Shaped<string[]> }
  }
}
