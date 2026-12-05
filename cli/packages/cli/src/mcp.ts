// The MCP surface. Every module is a tool, derived from the same `definition` the terminal reads —
// there is no second list to keep in step.
//
// STATELESS by construction. A new McpServer and a new transport are built per request, with
// `sessionIdGenerator: undefined`, and nothing is retained between calls. That is the point: these
// modules act on a repository on disk, so the repository IS the state. A session would add a second,
// weaker copy of it that goes stale the moment anything else writes to the tree.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadConfig, SOURCE_FLAG } from "@entelekheia/vibe-ops-core";
import type { ModuleFlag, ModulePlugin } from "@entelekheia/vibe-ops-core";
import { loadModule } from "./resolve.ts";
import { repoRootFrom, runModule } from "./run.ts";
import { createServer } from "node:http";

function shapeFor(plugin: ModulePlugin): Record<string, z.ZodType> {
  const shape: Record<string, z.ZodType> = {
    repo: z.string().optional().describe("Path inside the repository to act on. Defaults to the server's cwd."),
  };
  const { commands } = plugin.definition;
  if (commands !== undefined) {
    const names = commands.map((c) => c.name) as [string, ...string[]];
    const description = commands.map((c) => `${c.name}: ${c.summary}`).join(" | ");
    shape.command = z.enum(names).describe(description);
  }

  // Positional arguments, which every surface but this one already had. `mcp.ts` passed `args: []` and
  // nothing else, so a verb taking positionals — `task close <dossier>...`, `task guard <dossier>...` —
  // was reachable from a terminal and from nowhere else, failing over MCP as an empty batch rather than
  // as a missing input. Declared for every tool: nothing in a definition says "this command takes
  // positionals", and one static shape per tool is the same trade the flag union below already makes.
  shape.args = z
    .array(z.string())
    .optional()
    .describe("Positional arguments for the command — e.g. the dossier paths for task close/guard.");

  // A destructive command has a confirmation step on every other surface: the terminal prompts, and a
  // skill previews with --dry-run and waits. This is that step here. There is no prompt to run inside a
  // tool call, so consent has to be something the caller sends; `runModule` is what enforces it, because
  // `bin.ts` — where the terminal's prompt lives — is exactly the file this surface does not go through.
  if ((commands ?? []).some((c) => c.destructive === true) || plugin.definition.destructive === true) {
    shape.confirm = z
      .boolean()
      .optional()
      .describe("Required to run a destructive command. Preview with dry-run first; this is not undoable.");
  }
  // ONE STATIC SHAPE PER TOOL is the constraint, and it is the SDK's, not a choice made here: an input
  // schema is a single object shape, so a tool per noun cannot publish a different property set per verb.
  // Passing a discriminated union instead publishes `{"type":"object","properties":{}}` — measured
  // 2026-08-14, an empty schema, strictly worse than the union it would replace.
  //
  // So the union stays and is made honest two ways. `runModule` REFUSES a flag the dispatched verb does
  // not declare, naming the verb it belongs to, so an invited-but-invalid call fails loudly instead of
  // being accepted and ignored (Plan-027 Track 2 — before it, nothing rejected a flag on this path at
  // all). And every entry below says which verbs accept it, so a caller reading the schema can tell.
  // Each declaration of a flag, with the verb that made it — `undefined` for a module-level one, which
  // applies to every verb. Keyed by name, because the same name may be declared more than once and the
  // differences between those declarations are exactly what the published entry has to carry.
  const declarationsFor = new Map<string, { verb?: string; flag: ModuleFlag }[]>();
  const record = (flag: ModuleFlag, verb?: string): void => {
    const seen = declarationsFor.get(flag.name);
    if (seen === undefined) declarationsFor.set(flag.name, [{ verb, flag }]);
    else seen.push({ verb, flag });
  };
  for (const flag of plugin.definition.flags ?? []) record(flag);
  for (const command of commands ?? []) for (const flag of command.flags ?? []) record(flag, command.name);
  if (plugin.definition.needsSource === true) record(SOURCE_FLAG);

  for (const [name, declarations] of declarationsFor) {
    const scopedTo = declarations.map((one) => one.verb).filter((verb) => verb !== undefined);
    const scoped = scopedTo.length === declarations.length && scopedTo.length > 0;

    // A module-level flag applies to every verb and gets no prefix — tagging it would be noise on the
    // majority. The prefix is carried by the minority that is scoped, which is the whole point.
    //
    // Where several verbs declare the SAME name with DIFFERENT wording, each wording is published beside
    // the verbs that mean it, rather than one of them standing in for all. `records --type` is the case:
    // `resolve` takes two types and `list` takes four, so printing only the first left the entry saying
    // `adr | rfc` while its own enum accepted four — a contradiction inside one property.
    const byWording = new Map<string, string[]>();
    for (const { verb, flag } of declarations) {
      const seen = byWording.get(flag.description);
      if (seen === undefined) byWording.set(flag.description, verb === undefined ? [] : [verb]);
      else if (verb !== undefined) seen.push(verb);
    }
    const segments = [...byWording].map(([wording, verbs]) => (verbs.length === 0 ? wording : `[${verbs.join(", ")}] ${wording}`));

    // A REQUIREMENT CANNOT BE SCOPED IN A SHARED SHAPE, and getting this wrong breaks the sibling verbs
    // rather than the one being described: `records --type` is required by `resolve` and `list` while
    // `census` must run without it, so marking the property mandatory would make `census` unreachable
    // over MCP. Only a module-level requirement — one that holds for every verb — reaches the schema as
    // `required`. A scoped one is stated in the description and enforced by `runModule`, which is the
    // layer that knows which verb was dispatched.
    const requiredBy = declarations.filter((one) => one.flag.required === true).map((one) => one.verb);
    const mandatory = requiredBy.length === declarations.length && !scoped;
    const description = [
      segments.join("; "),
      !mandatory && requiredBy.length > 0 ? `(required for: ${requiredBy.join(", ")})` : undefined,
    ]
      .filter((part) => part !== undefined)
      .join(" ");

    // `choices` becomes an enum, so a client reads the accepted values rather than guessing them. Two
    // consequences, and the second was found by a test rather than by reasoning.
    //
    // An out-of-domain value is refused at the transport, before the module runs, so a module's own
    // guidance for a retired value is unreachable HERE. That is the right trade — a client reading the
    // schema never constructs the bad call — and the guidance still serves the terminal and any client
    // that ignores schemas, which is why the module keeps it.
    //
    // AN ENUM IN A SHARED SHAPE MUST BE THE UNION, for exactly the reason the property set is. `records`
    // declares `--type` twice: `resolve` takes `adr|rfc`, `list` takes all four. Publishing the first
    // declaration's domain made `records list --type plan` — a valid call — unconstructible over MCP,
    // rejected by the transport with a schema error. Narrowing per verb is `runModule`'s job and the
    // module's; the schema may only describe what SOME verb accepts. A flag some declaration leaves open
    // publishes no enum at all, since an open domain unions to an open domain.
    const domains = declarations.map((one) => one.flag.choices);
    const union = domains.every((one) => one !== undefined)
      ? [...new Set(domains.flatMap((one) => [...one!]))]
      : undefined;

    const base =
      declarations[0]!.flag.type === "boolean"
        ? z.boolean()
        : union !== undefined && union.length > 0
          ? z.enum(union as [string, ...string[]])
          : z.string();
    shape[name] = (mandatory ? base : base.optional()).describe(description);
  }
  return shape;
}

export async function buildServer(moduleNames: readonly string[]): Promise<McpServer> {
  const server = new McpServer({ name: "vibe-ops", version: "0.0.1" });

  // One config read for routing the governance nouns (ADR-0019) — the server is stateless per call for
  // everything else, and runModule re-reads the acting repository's cascade itself.
  const { config: routingConfig } = await loadConfig(repoRootFrom(process.cwd()));
  for (const name of moduleNames) {
    const plugin = await loadModule(name, routingConfig);
    const { id, summary } = plugin.definition;

    server.registerTool(
      id,
      // An object carrying `additionalProperties: false` as metadata, not the bare shape. The SDK wraps a
      // bare shape in `z.object`, and under Zod 4 that converts to a JSON Schema with no
      // `additionalProperties` at all, so every tool would advertise open input. Zod 3's converter emitted
      // `false` for the same shape. `z.strictObject` would publish it too, but it also turns an unknown
      // key from dropped into refused, ahead of `runModule` and its refusals that name the flag. The
      // metadata changes only what is advertised: an unknown key is still stripped, as before.
      { title: id, description: summary, inputSchema: z.object(shapeFor(plugin)).meta({ additionalProperties: false }) },
      async (input: Record<string, unknown>) => {
        const { repo, command, args, confirm, ...rest } = input;
        const lines: string[] = [];
        const result = await runModule({
          plugin,
          flags: rest as Record<string, string | boolean>,
          args: Array.isArray(args) ? (args as string[]).map(String) : [],
          cwd: typeof repo === "string" ? repo : process.cwd(),
          surface: "mcp",
          command: typeof command === "string" ? command : undefined,
          confirmed: confirm === true,
          sink: (message) => lines.push(message),
        });
        const text = [result.summary, ...lines].filter((part) => part !== undefined && part !== "").join("\n");
        return {
          content: [{ type: "text" as const, text: text === "" ? `${id} exited ${result.code}` : text }],
          // A non-zero exit is a finding, not a transport failure — the caller gets the output either
          // way and decides what it means. Marking it isError would hide the report behind an error.
          //
          // `summary` AND `output` travel here, not only in `content[0].text`. Measured against Claude
          // Code 2.1.226 (recorded in cli/AGENTS.md): a client renders `structuredContent` and DISCARDS
          // the text — which is how `agents-md` came back as `{failures: 0}` with its findings gone, and
          // how a refused verb came back as `exitCode: 2, data: null` with no reason attached to it.
          // That shape is worse than an error: it says the run happened and produced nothing.
          //
          // This is every module's refusal, not the destructive gate's. A module returning `{code, summary}`
          // and no `data` is the ordinary way to report anything a run stopped for, and all of them were
          // silent through this channel.
          structuredContent: {
            exitCode: result.code,
            data: result.data ?? null,
            summary: result.summary ?? null,
            output: lines,
          },
        };
      },
    );
  }

  return server;
}

export async function serveStdio(moduleNames: readonly string[]): Promise<void> {
  const server = await buildServer(moduleNames);
  await server.connect(new StdioServerTransport());
}

export async function serveHttp(moduleNames: readonly string[], port: number): Promise<void> {
  const http = createServer((req, res) => {
    if (req.method !== "POST" || !req.url?.startsWith("/mcp")) {
      res.writeHead(404).end();
      return;
    }
    // Per request, discarded with it. Building the server here rather than once is what makes the
    // "stateless" claim true rather than merely configured.
    void (async () => {
      const server = await buildServer(moduleNames);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res);
    })().catch(() => {
      if (!res.headersSent) res.writeHead(500).end();
    });
  });
  await new Promise<void>((resolve) => http.listen(port, resolve));
  process.stderr.write(`vibe-ops mcp listening on http://127.0.0.1:${port}/mcp (stateless)\n`);
}
