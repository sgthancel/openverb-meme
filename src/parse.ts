import { MEME_FORMAT, MEME_FORMAT_VERSION, type FlowIssue, type MemeEdge, type MemeFlow, type MemeNode } from "./types";
import type { MemeRegistry } from "./registry";

/**
 * Text syntax (one chain per line):
 *
 *   name: Stripe checkout
 *   🧾 → 👍 → 🔑 → 💳 → 🎉
 *   🔑 → 😡
 *   💳 → 🤯
 *
 * - A step is a symbol or a meme id: `💳` or `pay`. `->` works as well as `→`.
 * - The same symbol on several lines is the same step, which is how branches and loops are drawn.
 *   Add `#name` for a second, separate step of the same kind: `🧠#summary`.
 * - A label in quotes renames a step: `💳 "Charge card"`.
 * - `→[paid]` names a choice: `🔀 →[paid] 🎉`.
 * - Lines starting with `//` or `# ` are comments; `name:` and `description:` set the flow's name.
 */
const ARROW = /\s*(?:→|->|⟶)(?:\[([^\]]*)\])?\s*/;
const TOKEN = /^(\S+?)(?:#([A-Za-z0-9_-]+))?(?:\s+"([^"]*)")?$/;

export interface ParseResult {
  flow: MemeFlow;
  issues: FlowIssue[];
}

export function emptyFlow(name?: string): MemeFlow {
  return { format: MEME_FORMAT, version: MEME_FORMAT_VERSION, ...(name ? { name } : {}), nodes: [], edges: [] };
}

/** Edges into an error meme (🤯) without a choice name catch failures. */
function markErrorEdges(flow: MemeFlow, registry: MemeRegistry) {
  const role = (id: string) => registry.get(flow.nodes.find((n) => n.id === id)?.meme || "")?.role;
  for (const e of flow.edges) if (!e.when && role(e.to) === "error" && role(e.from) !== "error") e.onError = true;
}

function parseText(text: string, registry: MemeRegistry): ParseResult {
  const flow = emptyFlow();
  const issues: FlowIssue[] = [];
  const byKey = new Map<string, MemeNode>();
  const ids = new Set<string>();

  const nodeFor = (raw: string, line: number): MemeNode | null => {
    const m = raw.trim().match(TOKEN);
    if (!m) {
      issues.push({ level: "error", message: `Can't read "${raw.trim()}"`, line });
      return null;
    }
    const [, symbolOrId, tag, label] = m;
    const meme = registry.get(symbolOrId);
    const memeId = meme?.id ?? symbolOrId;
    const key = `${memeId}#${tag ?? ""}`;
    let node = byKey.get(key);
    if (!node) {
      let id = tag ? `${memeId}-${tag}` : memeId;
      for (let i = 2; ids.has(id); i++) id = `${tag ? `${memeId}-${tag}` : memeId}-${i}`;
      ids.add(id);
      node = { id, meme: memeId };
      byKey.set(key, node);
      flow.nodes.push(node);
    }
    if (label !== undefined && label !== node.label) {
      if (node.label) issues.push({ level: "warning", message: `"${raw.trim()}" is labelled differently elsewhere; using "${label}"`, line, node: node.id });
      node.label = label;
    }
    return node;
  };

  text.split(/\r?\n/).forEach((rawLine, i) => {
    const line = i + 1;
    const s = rawLine.trim();
    if (!s || s.startsWith("//") || /^#(\s|$)/.test(s)) return;
    const header = s.match(/^(name|description):\s*(.*)$/i);
    if (header && !ARROW.test(s)) {
      flow[header[1].toLowerCase() as "name" | "description"] = header[2].trim();
      return;
    }
    const parts = s.split(new RegExp(ARROW.source));
    // split() with one capture group gives: token, when, token, when, token...
    let prev: MemeNode | null = null;
    for (let p = 0; p < parts.length; p += 2) {
      const node = nodeFor(parts[p], line);
      if (!node) return;
      if (prev) {
        const when = parts[p - 1]?.trim() || undefined;
        if (!flow.edges.some((e) => e.from === prev!.id && e.to === node.id && e.when === when)) flow.edges.push({ from: prev.id, to: node.id, ...(when ? { when } : {}) });
      }
      prev = node;
    }
  });
  markErrorEdges(flow, registry);
  return { flow, issues };
}

/** Anything with nodes + connections/edges: this package's format, the spec v0.1 JSON, or a node-graph editor. */
function parseObject(obj: any, registry: MemeRegistry): ParseResult {
  const issues: FlowIssue[] = [];
  const flow = emptyFlow(obj.name ?? obj.flowName);
  if (obj.description) flow.description = String(obj.description);
  if (Array.isArray(obj.packs)) flow.packs = obj.packs.map(String);
  if (!Array.isArray(obj.nodes)) return { flow, issues: [{ level: "error", message: "A flow needs a nodes list" }] };

  const seen = new Set<string>();
  for (const n of obj.nodes) {
    const id = String(n?.id ?? "");
    if (!id) {
      issues.push({ level: "error", message: "Every step needs an id" });
      continue;
    }
    if (seen.has(id)) {
      issues.push({ level: "error", message: `Two steps share the id "${id}"`, node: id });
      continue;
    }
    seen.add(id);
    // Where the meme can be: this format / spec v0.1 (`meme`), or a canvas node's emoji icon.
    const raw = String(n.meme ?? n.data?.meme ?? n.data?.icon ?? n.icon ?? "");
    const meme = registry.get(raw);
    const node: MemeNode = { id, meme: meme?.id ?? raw };
    const label = n.label ?? n.data?.label ?? (n.type && meme && n.type !== meme.label ? n.type : undefined);
    if (label && label !== meme?.label) node.label = String(label);
    if (n.params && typeof n.params === "object") node.params = n.params;
    flow.nodes.push(node);
  }

  const rawEdges: any[] = Array.isArray(obj.edges) ? obj.edges : Array.isArray(obj.connections) ? obj.connections : [];
  for (const e of rawEdges) {
    const [from, to] = Array.isArray(e) ? e : [e?.from ?? e?.source, e?.to ?? e?.target];
    if (from === undefined || to === undefined) {
      issues.push({ level: "error", message: `Can't read connection ${JSON.stringify(e)}` });
      continue;
    }
    const edge: MemeEdge = { from: String(from), to: String(to) };
    if (!Array.isArray(e) && e.when) edge.when = String(e.when);
    if (!Array.isArray(e) && e.onError) edge.onError = true;
    flow.edges.push(edge);
  }
  markErrorEdges(flow, registry);
  return { flow, issues };
}

/**
 * Read a flow from text (`🧾 → 👍 → 🎉`), JSON text, or an object. Symbols are resolved to meme
 * ids. Unknown memes are kept as written; checkFlow reports them.
 */
export function parseFlow(input: string | object, registry: MemeRegistry): ParseResult {
  if (typeof input === "string") {
    const s = input.trim();
    if (s.startsWith("{")) {
      try {
        return parseObject(JSON.parse(s), registry);
      } catch (err) {
        return { flow: emptyFlow(), issues: [{ level: "error", message: `Not valid JSON: ${(err as Error).message}` }] };
      }
    }
    return parseText(input, registry);
  }
  if (!input || typeof input !== "object") return { flow: emptyFlow(), issues: [{ level: "error", message: "Nothing to read" }] };
  return parseObject(input, registry);
}
