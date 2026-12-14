import type { MemeEdge, MemeFlow, MemeNode, ResolvedMeme } from "./types";
import type { MemeRegistry } from "./registry";
import { checkFlow } from "./validate";

/** The OpenVerb action shape (same as the `openverb` package). */
export interface Action {
  verb: string;
  params?: Record<string, unknown>;
}

export interface ActionResult {
  verb: string;
  status: "success" | "error";
  data?: unknown;
  error_message?: string;
}

/** Anything that runs OpenVerb actions, e.g. createExecutor(library) from the `openverb` package. */
export interface ActionExecutor {
  execute(action: Action): Promise<ActionResult> | ActionResult;
}

export interface Choice {
  node: MemeNode;
  meme: ResolvedMeme;
  /** Names of the ways out (an edge's `when`, or the next step's id when unnamed). */
  options: string[];
  /** Results of the steps run so far, by step id. */
  results: Record<string, unknown>;
}

export interface RunOptions {
  /** Runs the action memes. Without one, the flow is a dry run: every action succeeds with no data. */
  executor?: ActionExecutor;
  /** Values for ${inputs.x} in step params. */
  inputs?: Record<string, unknown>;
  /** Decide at 🔀, 🔁 and other steps with several ways out. Return one of `options`. */
  choose?: (choice: Choice) => string | Promise<string>;
  /** Stop after this many steps (protects against endless loops). Default 1000. */
  maxSteps?: number;
  /** Called after each step, e.g. to show progress. */
  onStep?: (step: RunStep) => void;
  /** Wait for 💤 for real. Default true; tests turn it off. */
  realWaits?: boolean;
}

export interface RunStep {
  node: string;
  meme: string;
  verb: string;
  status: "success" | "error" | "skipped";
  data?: unknown;
  error?: string;
  /** For choices: which way the flow went. */
  chose?: string;
}

export interface RunResult {
  /** How the flow ended: at 🎉, 😡 or 🤯, unhandled failure (error), or stopped early (incomplete). */
  outcome: "success" | "denied" | "error" | "incomplete";
  /** The step it ended on. */
  endedAt?: string;
  steps: RunStep[];
  /** Why it stopped, when it didn't reach an ending normally. */
  message?: string;
}

/** Replace ${inputs.x} and ${stepId.path} in params. A string that is only one reference keeps the value's type. */
export function resolveParams(params: Record<string, unknown> | undefined, inputs: Record<string, unknown>, results: Record<string, unknown>) {
  const lookup = (path: string) => {
    const [head, ...rest] = path.trim().split(".");
    let v: any = head === "inputs" ? inputs : results[head];
    for (const p of rest) v = v?.[p];
    return v;
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const whole = v.match(/^\$\{([^}]+)\}$/);
      if (whole) return lookup(whole[1]);
      return v.replace(/\$\{([^}]+)\}/g, (m, p) => {
        const x = lookup(p);
        return x === undefined ? m : String(x);
      });
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return (walk(params || {}) as Record<string, unknown>) ?? {};
}

// Present in browsers, Node, Deno and Bun; declared here so the package needs no environment types.
declare function setTimeout(callback: () => void, ms: number): unknown;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Run a flow. Action memes go to the executor; flow memes are handled here: 🔀/🔁 choose a way out,
 * 💤 waits, and 🎉/😡/🤯 end the flow. A failing step follows its error connection (to 🤯) if it
 * has one; otherwise the run ends with outcome "error".
 *
 * The flow is checked first and isn't run if it has errors.
 */
export async function runFlow(flow: MemeFlow, registry: MemeRegistry, options: RunOptions = {}): Promise<RunResult> {
  const check = checkFlow(flow, registry);
  if (!check.ok) {
    const first = check.issues.find((i) => i.level === "error")!;
    return { outcome: "incomplete", steps: [], message: `The flow can't run: ${first.message}` };
  }
  const maxSteps = options.maxSteps ?? 1000;
  const inputs = options.inputs ?? {};
  const results: Record<string, unknown> = {};
  const steps: RunStep[] = [];
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const hasIncoming = new Set(flow.edges.map((e) => e.to));
  const record = (s: RunStep) => {
    steps.push(s);
    options.onStep?.(s);
  };

  let current: MemeNode | undefined = flow.nodes.find((n) => !hasIncoming.has(n.id));
  let previous: unknown; // the last step's result, which a 🔀 / 🔁 after it can choose by
  while (current) {
    if (steps.length >= maxSteps) return { outcome: "incomplete", endedAt: current.id, steps, message: `Stopped after ${maxSteps} steps` };
    const node: MemeNode = current;
    const meme = registry.get(node.meme)!;
    const base = { node: node.id, meme: meme.id, verb: meme.verb };

    // Endings
    if (meme.role === "success" || meme.role === "denied" || meme.role === "error") {
      record({ ...base, status: "success" });
      return { outcome: meme.role, endedAt: node.id, steps };
    }

    // Run the step
    let failed: string | undefined;
    let data: unknown;
    if (meme.role === "action" || meme.role === "trigger") {
      const params = resolveParams(node.params, inputs, results);
      try {
        if (meme.verb === "flow.wait") {
          const ms = Number(params.ms ?? (params.seconds !== undefined ? Number(params.seconds) * 1000 : 0)) || 0;
          if (options.realWaits !== false && ms > 0) await sleep(ms);
          data = { waited: ms };
        } else if (options.executor) {
          const r = await options.executor.execute({ verb: meme.verb, params });
          if (r?.status === "success") data = r.data;
          else failed = r?.error_message || `${meme.verb} failed`;
        } else data = null; // dry run
      } catch (err: any) {
        failed = err?.message || String(err);
      }
    }
    results[node.id] = failed ? { failed: true, error: failed } : data;

    const outs = flow.edges.filter((e) => e.from === node.id && !e.onError);
    if (failed) {
      record({ ...base, status: "error", error: failed });
      const handler = flow.edges.find((e) => e.from === node.id && e.onError);
      if (!handler) return { outcome: "error", endedAt: node.id, steps, message: failed };
      previous = results[node.id];
      current = byId.get(handler.to);
      continue;
    }

    // Which way next
    let edge: MemeEdge | undefined = outs[0];
    let chose: string | undefined;
    if (outs.length > 1) {
      const optionName = (e: MemeEdge) => e.when ?? e.to;
      const names = outs.map(optionName);
      let pick: string | undefined;
      if (options.choose) pick = await options.choose({ node, meme, options: names, results });
      else {
        // A step can choose by returning { choice: "name" }: an action with several ways out
        // chooses for itself; a 🔀 / 🔁 (which runs nothing) uses the step before it.
        const fromData = ((meme.role === "branch" || meme.role === "loop" ? previous : data) as any)?.choice;
        pick = typeof fromData === "string" && names.includes(fromData) ? fromData : names.find((n) => n === "else" || n === "default") ?? names[0];
      }
      edge = outs.find((e) => optionName(e) === pick);
      if (!edge) return { outcome: "incomplete", endedAt: node.id, steps: [...steps, { ...base, status: "success", data }], message: `"${pick}" isn't a way out of ${meme.symbol} ${meme.label}` };
      chose = pick;
      results[node.id] = { ...(typeof data === "object" && data ? data : { value: data }), choice: pick };
    }
    record({ ...base, status: "success", ...(data !== undefined && data !== null ? { data } : {}), ...(chose ? { chose } : {}) });
    if (meme.role === "action" || meme.role === "trigger") previous = data;
    current = edge ? byId.get(edge.to) : undefined;
  }
  return { outcome: "incomplete", steps, message: "The flow stopped without reaching an ending" };
}
