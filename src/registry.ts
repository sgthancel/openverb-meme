import type { Meme, MemePack, ResolvedMeme } from "./types";

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Emoji often arrive with or without the variation selector (U+FE0F); treat both the same. */
export const normalizeSymbol = (s: string) => s.replace(/️/g, "").trim();

/** Check a pack's shape. Returns problems; an empty list means the pack is fine. */
export function checkPack(pack: MemePack): string[] {
  const problems: string[] = [];
  if (!pack || typeof pack !== "object") return ["a pack must be an object"];
  if (!ID.test(pack.id || "")) problems.push(`pack id "${pack.id}" must be lowercase letters, numbers and dashes`);
  if (!Array.isArray(pack.memes) || !pack.memes.length) problems.push(`pack "${pack.id}" has no memes`);
  const ids = new Set<string>();
  const symbols = new Set<string>();
  for (const m of pack.memes || []) {
    if (!m || typeof m !== "object") {
      problems.push(`pack "${pack.id}": every meme must be an object`);
      continue;
    }
    const where = `pack "${pack.id}", meme "${m.id}"`;
    if (!ID.test(m.id || "")) problems.push(`${where}: id must be lowercase letters, numbers and dashes`);
    if (ids.has(m.id)) problems.push(`${where}: duplicate id`);
    ids.add(m.id);
    if (!m.symbol?.trim()) problems.push(`${where}: needs a symbol`);
    if (!m.label?.trim()) problems.push(`${where}: needs a label`);
    if (!/^[a-z][\w-]*(\.[a-z][\w-]*)+$/i.test(m.verb || "")) problems.push(`${where}: verb "${m.verb}" should look like "namespace.action"`);
    for (const s of [m.symbol, ...(m.aliases || [])].filter(Boolean)) {
      const n = normalizeSymbol(s);
      if (symbols.has(n)) problems.push(`${where}: symbol ${s} is used twice in this pack`);
      symbols.add(n);
    }
  }
  return problems;
}

export class MemeRegistry {
  private byId = new Map<string, ResolvedMeme>();
  private bySymbol = new Map<string, ResolvedMeme>();
  private byVerbMap = new Map<string, ResolvedMeme>();
  /** Symbols or ids claimed by more than one pack; the first pack keeps them. */
  readonly conflicts: string[] = [];
  readonly packs: MemePack[] = [];

  constructor(packs: MemePack[]) {
    for (const pack of packs) this.add(pack);
  }

  /** Add a pack. Earlier packs win when two packs claim the same id or symbol. */
  add(pack: MemePack) {
    const problems = checkPack(pack);
    if (problems.length) throw new Error(`Invalid meme pack:\n- ${problems.join("\n- ")}`);
    this.packs.push(pack);
    for (const m of pack.memes) {
      const resolved: ResolvedMeme = { ...m, role: m.role || "action", pack: pack.id };
      if (this.byId.has(m.id)) this.conflicts.push(`meme id "${m.id}" (pack ${pack.id}) is already taken by pack ${this.byId.get(m.id)!.pack}`);
      else this.byId.set(m.id, resolved);
      for (const s of [m.symbol, ...(m.aliases || [])]) {
        const n = normalizeSymbol(s);
        if (this.bySymbol.has(n)) this.conflicts.push(`symbol ${s} (pack ${pack.id}) is already taken by pack ${this.bySymbol.get(n)!.pack}`);
        else this.bySymbol.set(n, resolved);
      }
      if (!this.byVerbMap.has(m.verb)) this.byVerbMap.set(m.verb, resolved);
    }
    return this;
  }

  /** Look a meme up by id ("pay") or symbol ("💳"). */
  get(idOrSymbol: string): ResolvedMeme | undefined {
    const key = idOrSymbol.trim();
    return this.byId.get(key.toLowerCase()) ?? this.bySymbol.get(normalizeSymbol(key));
  }

  /** The first meme that stands for a verb, for turning .ov actions back into memes. */
  byVerb(verb: string): ResolvedMeme | undefined {
    return this.byVerbMap.get(verb);
  }

  list(): ResolvedMeme[] {
    return [...this.byId.values()];
  }
}

/** Build a registry from packs, e.g. createRegistry(corePack, filesystemPack). */
export function createRegistry(...packs: MemePack[]) {
  return new MemeRegistry(packs);
}

/** Convenience for a meme definition with type checking. */
export const defineMeme = (m: Meme) => m;
export const definePack = (p: MemePack) => p;
