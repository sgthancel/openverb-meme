import type { MemePack } from "./types";

/** The OpenVerb verb library shape (same as the `openverb` package's VerbLibrary). */
export interface VerbLibrary {
  namespace: string;
  version: string;
  description?: string;
  verbs: Array<{
    name: string;
    category: string;
    description: string;
    params: Record<string, { type: string; description?: string; required?: boolean }>;
  }>;
}

/**
 * An OpenVerb verb library for the action memes in a pack, so an app can do
 * `createExecutor(packToVerbLibrary(corePack))` and register handlers for the memes it supports.
 * Flow memes (🔀 🔁 💤 🎉 😡 🤯) are left out: runFlow handles them.
 */
export function packToVerbLibrary(pack: MemePack): VerbLibrary {
  const verbs = new Map<string, VerbLibrary["verbs"][number]>();
  for (const m of pack.memes) {
    const role = m.role ?? "action";
    if ((role !== "action" && role !== "trigger") || m.verb.startsWith("flow.") || verbs.has(m.verb)) continue;
    verbs.set(m.verb, {
      name: m.verb,
      category: m.verb.split(".")[0],
      description: `${m.symbol} ${m.label}${m.description ? `: ${m.description}` : ""}`,
      params: Object.fromEntries(Object.entries(m.params ?? {}).map(([k, p]) => [k, { type: p.type, ...(p.description ? { description: p.description } : {}), ...(p.required ? { required: true } : {}) }])),
    });
  }
  return { namespace: `meme.${pack.id}`, version: pack.version, description: pack.description, verbs: [...verbs.values()] };
}
