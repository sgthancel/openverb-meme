import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { MEME_FORMAT, MEME_FORMAT_VERSION, type FlowIssue, type MemeFlow, type MemeNode } from "./types";
import type { MemeRegistry } from "./registry";
import { emptyFlow, parseFlow, type ParseResult } from "./parse";

/** The parts of an OpenVerb .ov document this package reads and writes (see @openverb/format). */
export interface OvAction {
  verb: string;
  params?: Record<string, unknown>;
  returns?: string;
  condition?: string;
  description?: string;
}

export interface OvDocument {
  version: string;
  name?: string;
  description?: string;
  metadata?: Record<string, any>;
  requires?: { libraries?: string[] };
  permissions?: string[];
  inputs?: Record<string, { type: string; default?: unknown; description?: string }>;
  actions: OvAction[];
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** A step id as a .ov variable name (letters, digits, underscore). */
const varName = (id: string) => id.replace(/[^A-Za-z0-9_]/g, "_").replace(/^(\d)/, "_$1");

function inputRefs(value: unknown, out: Set<string>) {
  if (typeof value === "string") for (const m of value.matchAll(/\$\{\s*inputs\.([A-Za-z0-9_]+)/g)) out.add(m[1]);
  else if (Array.isArray(value)) value.forEach((v) => inputRefs(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => inputRefs(v, out));
}

/**
 * Compile a flow to an OpenVerb .ov document.
 *
 * `actions` lists every step in order, so any OpenVerb tool can read and run the straight path;
 * steps that only run on a choice or an error carry a `condition`. The complete graph (branches,
 * loops, error handlers) is kept in `metadata.meme`, so fromOv gives back exactly the same flow.
 */
export function toOv(flow: MemeFlow, registry: MemeRegistry): { doc: OvDocument; text: string } {
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const hasIncoming = new Set(flow.edges.map((e) => e.to));

  // Breadth-first from the starts: normal paths before error handlers.
  const order: MemeNode[] = [];
  const seen = new Set<string>();
  const queue = flow.nodes.filter((n) => !hasIncoming.has(n.id)).map((n) => n.id);
  const visit = (ids: string[]) => {
    while (ids.length) {
      const id = ids.shift()!;
      if (seen.has(id) || !byId.has(id)) continue;
      seen.add(id);
      order.push(byId.get(id)!);
      const next = flow.edges.filter((e) => e.from === id);
      ids.push(...next.filter((e) => !e.onError).map((e) => e.to), ...next.filter((e) => e.onError).map((e) => e.to));
    }
  };
  visit(queue);
  visit(flow.nodes.map((n) => n.id)); // anything unreachable still appears

  const inputs = new Set<string>();
  const packs = new Set<string>();
  const actions: OvAction[] = order.map((node) => {
    const meme = registry.get(node.meme);
    if (meme) packs.add(meme.pack);
    inputRefs(node.params, inputs);
    const incoming = flow.edges.filter((e) => e.to === node.id);
    const conditional = incoming.length > 0 && incoming.every((e) => e.when || e.onError);
    const condition = conditional
      ? incoming.map((e) => (e.onError ? `\${${varName(e.from)}.failed}` : `\${${varName(e.from)}.choice} == "${e.when}"`)).join(" || ")
      : undefined;
    return {
      verb: meme?.verb ?? `custom.${node.meme}`,
      description: `${meme?.symbol ?? "?"} ${node.label || meme?.label || node.meme}`,
      ...(node.params && Object.keys(node.params).length ? { params: clone(node.params) } : {}),
      returns: varName(node.id),
      ...(condition ? { condition } : {}),
    };
  });

  const doc: OvDocument = {
    version: "1.0",
    ...(flow.name ? { name: flow.name } : {}),
    ...(flow.description ? { description: flow.description } : {}),
    metadata: {
      created_with: "@openverb/meme",
      meme: { format: MEME_FORMAT, version: MEME_FORMAT_VERSION, packs: [...packs], nodes: clone(flow.nodes), edges: clone(flow.edges) },
    },
    ...(inputs.size ? { inputs: Object.fromEntries([...inputs].map((i) => [i, { type: "string" }])) } : {}),
    actions,
  };
  // aliasDuplicateObjects: write repeated values out in full, never as YAML &anchors / *aliases.
  return { doc, text: stringifyYaml(doc, { lineWidth: 0, aliasDuplicateObjects: false }) };
}

/**
 * Read a .ov document (text or object) as a meme flow. Documents written by toOv come back exactly.
 * Any other .ov (e.g. a FolderCopilot automation) becomes a chain of memes, matched by verb.
 */
export function fromOv(input: string | object, registry: MemeRegistry): ParseResult {
  let doc: any = input;
  if (typeof input === "string") {
    try {
      doc = parseYaml(input);
    } catch (err) {
      return { flow: emptyFlow(), issues: [{ level: "error", message: `Not a readable .ov document: ${(err as Error).message.split("\n")[0]}` }] };
    }
  }
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.actions)) return { flow: emptyFlow(), issues: [{ level: "error", message: "Not an OpenVerb .ov document (no actions)" }] };

  const saved = doc.metadata?.meme;
  if (saved && Array.isArray(saved.nodes)) {
    return parseFlow({ ...saved, name: doc.name, description: doc.description }, registry);
  }

  const issues: FlowIssue[] = [];
  const flow: MemeFlow = { ...emptyFlow(doc.name), ...(doc.description ? { description: String(doc.description) } : {}) };
  const ids = new Set<string>();
  const unique = (base: string) => {
    let id = base;
    for (let i = 2; ids.has(id); i++) id = `${base}-${i}`;
    ids.add(id);
    return id;
  };
  const custom = registry.get("custom");
  doc.actions.forEach((a: OvAction, i: number) => {
    const meme = registry.byVerb(String(a?.verb ?? ""));
    const node: MemeNode = { id: unique(a?.returns ? String(a.returns) : `step-${i + 1}`), meme: meme?.id ?? custom?.id ?? String(a?.verb) };
    if (!meme) issues.push({ level: "warning", message: `No meme for the verb "${a?.verb}"; shown as ${custom ? custom.symbol + " " + custom.label : "an unknown step"}`, node: node.id });
    if (!meme && custom) node.label = String(a?.verb);
    if (a?.params && typeof a.params === "object") node.params = a.params;
    if (a?.condition) issues.push({ level: "warning", message: `Step ${i + 1} has a condition (${a.condition}); it's shown as a plain step`, node: node.id });
    flow.nodes.push(node);
    if (i > 0) flow.edges.push({ from: flow.nodes[i - 1].id, to: node.id });
  });
  const last = flow.nodes[flow.nodes.length - 1];
  const lastRole = last && registry.get(last.meme)?.role;
  const success = registry.list().find((m) => m.role === "success");
  if (last && lastRole !== "success" && lastRole !== "denied" && lastRole !== "error" && success) {
    const end = { id: unique("done"), meme: success.id };
    flow.nodes.push(end);
    flow.edges.push({ from: last.id, to: end.id });
  }
  return { flow, issues };
}
