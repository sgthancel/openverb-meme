import { MEME_FORMAT, MEME_FORMAT_VERSION, type FlowIssue, type MemeFlow, type ResolvedMeme } from "./types";
import type { MemeRegistry } from "./registry";

export const MAX_STEPS = 500;
const TERMINAL = new Set(["success", "denied", "error"]);

export interface CheckOptions {
  /** Verbs the host app can run (e.g. executor.getVerbs()). Memes whose verb is missing get a warning. */
  availableVerbs?: string[];
}

export interface CheckResult {
  ok: boolean;
  issues: FlowIssue[];
}

/**
 * Check a flow against the Meme Coding grammar:
 * - every step is a known meme and every connection joins two steps;
 * - the flow starts somewhere and every path ends in 🎉, 😡 or 🤯;
 * - nothing comes after an ending;
 * - anything that repeats goes through 🔁;
 * - choices (🔀, 🔁) name their ways out.
 */
export function checkFlow(flow: MemeFlow, registry: MemeRegistry, options: CheckOptions = {}): CheckResult {
  const issues: FlowIssue[] = [];
  const error = (message: string, node?: string) => issues.push({ level: "error", message, ...(node ? { node } : {}) });
  const warn = (message: string, node?: string) => issues.push({ level: "warning", message, ...(node ? { node } : {}) });

  if (flow?.format !== MEME_FORMAT || flow?.version !== MEME_FORMAT_VERSION) error(`Not an ${MEME_FORMAT} v${MEME_FORMAT_VERSION} flow`);
  if (!Array.isArray(flow?.nodes) || !flow.nodes.length) {
    error("The flow is empty");
    return { ok: false, issues };
  }
  if (flow.nodes.length > MAX_STEPS) error(`The flow has ${flow.nodes.length} steps; the limit is ${MAX_STEPS}`);
  const edges = Array.isArray(flow.edges) ? flow.edges : [];

  // Steps and memes
  const memes = new Map<string, ResolvedMeme>();
  const ids = new Set<string>();
  for (const n of flow.nodes) {
    if (ids.has(n.id)) error(`Two steps share the id "${n.id}"`, n.id);
    ids.add(n.id);
    const meme = registry.get(n.meme);
    if (!meme) error(`"${n.meme}" isn't a known meme. Add the pack that defines it.`, n.id);
    else memes.set(n.id, meme);
  }
  const name = (id: string) => {
    const m = memes.get(id);
    const n = flow.nodes.find((x) => x.id === id);
    return m ? `${m.symbol} ${n?.label || m.label}` : `"${id}"`;
  };

  // Connections
  for (const e of edges) {
    if (!ids.has(e.from)) error(`A connection starts at "${e.from}", which isn't a step`);
    if (!ids.has(e.to)) error(`A connection goes to "${e.to}", which isn't a step`);
  }
  const valid = edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const out = (id: string) => valid.filter((e) => e.from === id && !e.onError);

  // Endings and dead ends
  if (![...memes.values()].some((m) => TERMINAL.has(m.role))) error("A flow must end in 🎉 Success, 😡 Access denied or 🤯 Error");
  for (const n of flow.nodes) {
    const m = memes.get(n.id);
    if (!m) continue;
    const next = out(n.id);
    if (TERMINAL.has(m.role)) {
      if (valid.some((e) => e.from === n.id)) error(`${name(n.id)} ends the flow, so nothing can come after it`, n.id);
      continue;
    }
    if (!next.length) error(`${name(n.id)} goes nowhere. Connect it to the next step, or end it with 🎉, 😡 or 🤯.`, n.id);
    const errs = valid.filter((e) => e.from === n.id && e.onError);
    if (errs.length > 1) warn(`${name(n.id)} has ${errs.length} error handlers; only the first is used`, n.id);

    // Choices
    if (next.length > 1) {
      const names = next.map((e) => e.when).filter(Boolean) as string[];
      if (new Set(names).size !== names.length) error(`${name(n.id)} has two ways out with the same name`, n.id);
      if ((m.role === "branch" || m.role === "loop") && names.length < next.length) warn(`${name(n.id)} has ${next.length} ways out; name each one (→[name]) so it's clear which to take`, n.id);
    } else if (m.role === "branch") warn(`${name(n.id)} has only one way out, so there's nothing to choose`, n.id);

    // Verbs the host can run, and required params
    if (options.availableVerbs && (m.role === "action" || m.role === "trigger") && !m.verb.startsWith("flow.") && !options.availableVerbs.includes(m.verb)) {
      warn(`${name(n.id)} needs the verb ${m.verb}, which this app doesn't provide`, n.id);
    }
    for (const [p, def] of Object.entries(m.params || {})) {
      if (def.required && n.params?.[p] === undefined) warn(`${name(n.id)} needs "${p}"`, n.id);
    }
  }

  // Start and reachability
  const hasIncoming = new Set(valid.map((e) => e.to));
  const starts = flow.nodes.filter((n) => !hasIncoming.has(n.id));
  if (!starts.length) error("The flow has no starting step: every step has something before it");
  else if (starts.length > 1) warn(`The flow starts in ${starts.length} places: ${starts.map((s) => name(s.id)).join(", ")}`);
  const reached = new Set<string>();
  const stack = starts.map((s) => s.id);
  while (stack.length) {
    const id = stack.pop()!;
    if (reached.has(id)) continue;
    reached.add(id);
    for (const e of valid) if (e.from === id) stack.push(e.to);
  }
  for (const n of flow.nodes) if (starts.length && !reached.has(n.id)) warn(`${name(n.id)} can never be reached`, n.id);

  // Repeats must go through a loop (strongly connected groups of steps)
  for (const group of stronglyConnected(flow.nodes.map((n) => n.id), valid.filter((e) => !e.onError))) {
    const cyclic = group.length > 1 || valid.some((e) => e.from === group[0] && e.to === group[0] && !e.onError);
    if (cyclic && !group.some((id) => memes.get(id)?.role === "loop")) {
      error(`These steps repeat without a 🔁 Loop: ${group.map(name).join(" → ")}. Put 🔁 in the cycle.`, group[0]);
    }
  }

  return { ok: !issues.some((i) => i.level === "error"), issues };
}

/** Tarjan's algorithm: groups of steps that can reach each other. */
function stronglyConnected(ids: string[], edges: { from: string; to: string }[]): string[][] {
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const groups: string[][] = [];
  const visit = (v: string) => {
    idx.set(v, index);
    low.set(v, index++);
    stack.push(v);
    onStack.add(v);
    for (const e of edges) {
      if (e.from !== v) continue;
      if (!idx.has(e.to)) {
        visit(e.to);
        low.set(v, Math.min(low.get(v)!, low.get(e.to)!));
      } else if (onStack.has(e.to)) low.set(v, Math.min(low.get(v)!, idx.get(e.to)!));
    }
    if (low.get(v) === idx.get(v)) {
      const group: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        group.push(w);
      } while (w !== v);
      groups.push(group.reverse());
    }
  };
  for (const id of ids) if (!idx.has(id)) visit(id);
  return groups;
}
