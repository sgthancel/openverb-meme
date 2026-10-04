import type { MemeEdge, MemeFlow, MemeNode } from "./types";
import type { MemeRegistry } from "./registry";

/** How one step is written in text: symbol, #name when needed, and a "label" when renamed. */
export function stepToken(node: MemeNode, registry: MemeRegistry): string {
  const meme = registry.get(node.meme);
  const symbol = meme?.symbol ?? node.meme;
  const memeId = meme?.id ?? node.meme;
  let tag = "";
  if (node.id !== memeId) tag = "#" + (node.id.startsWith(memeId + "-") ? node.id.slice(memeId.length + 1) : node.id);
  return `${symbol}${tag}${node.label ? ` "${node.label}"` : ""}`;
}

/**
 * Write a flow as arrow text, one chain per line, e.g. "🧾 → 👍 → 🔑 → 💳 → 🎉". Parsing the
 * result with parseFlow gives back the same steps and connections. Params aren't part of the text
 * form; keep JSON or .ov for flows that have them.
 */
export function toText(flow: MemeFlow, registry: MemeRegistry): string {
  const lines: string[] = [];
  if (flow.name) lines.push(`name: ${flow.name}`);
  if (flow.description) lines.push(`description: ${flow.description}`);

  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const used = new Set<MemeEdge>();
  const incoming = new Set(flow.edges.map((e) => e.to));
  const arrow = (e: MemeEdge) => (e.when ? ` →[${e.when}] ` : " → ");
  const nextUnused = (id: string) =>
    flow.edges.find((e) => e.from === id && !used.has(e) && !e.onError) ?? flow.edges.find((e) => e.from === id && !used.has(e));

  const chainFrom = (start: MemeNode) => {
    let text = stepToken(start, registry);
    const seen = new Set([start.id]);
    let cur = start.id;
    for (let e = nextUnused(cur); e; e = nextUnused(cur)) {
      used.add(e);
      const to = byId.get(e.to);
      text += arrow(e) + (to ? stepToken(to, registry) : e.to);
      if (!to || seen.has(to.id)) break; // a loop back: stop this line
      seen.add(to.id);
      cur = to.id;
    }
    lines.push(text);
  };

  const ordered = [...flow.nodes.filter((n) => !incoming.has(n.id)), ...flow.nodes.filter((n) => incoming.has(n.id))];
  for (const node of ordered) {
    const hasEdges = flow.edges.some((e) => e.from === node.id || e.to === node.id);
    if (!hasEdges) lines.push(stepToken(node, registry));
    while (nextUnused(node.id)) chainFrom(node);
  }
  return lines.join("\n") + "\n";
}
