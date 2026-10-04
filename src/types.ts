/**
 * Meme Coding for OpenVerb.
 *
 * A meme is a human-readable picture of an OpenVerb action: 💳 means `payment.charge`. The meme's
 * stable `id` is what flows store, never the emoji, so packs can change symbols without breaking
 * anything. OpenVerb is the execution standard; memes are the visual language on top of it.
 */

/** What a meme does in a flow. Most memes are actions; a few shape the flow itself. */
export type MemeRole =
  /** Runs its verb, then continues. */
  | "action"
  /** Starts a flow when something happens (👀). Runs its verb like an action. */
  | "trigger"
  /** Chooses one of several next steps (🔀). */
  | "branch"
  /** Repeats part of a flow (🔁). Every cycle in a flow must pass through one. */
  | "loop"
  /** Ends the flow: success (🎉). */
  | "success"
  /** Ends the flow: refused / unauthorized (😡). */
  | "denied"
  /** Ends the flow: failure, and catches errors from the step before it (🤯). */
  | "error";

export interface MemeParam {
  type: "string" | "number" | "boolean" | "object" | "array";
  description?: string;
  required?: boolean;
}

export interface Meme {
  /** Stable id stored in flows, e.g. "pay". Lowercase letters, numbers and dashes. */
  id: string;
  /** How the meme looks, e.g. "💳". */
  symbol: string;
  /** Other symbols that mean the same meme, e.g. 🔄 for 🔁. */
  aliases?: string[];
  /** Short human name, e.g. "Payment". Always shown next to the symbol. */
  label: string;
  /** The OpenVerb verb this meme stands for, e.g. "payment.charge". */
  verb: string;
  /** Defaults to "action". */
  role?: MemeRole;
  description?: string;
  params?: Record<string, MemeParam>;
}

export interface MemePack {
  /** e.g. "core", "filesystem". */
  id: string;
  name: string;
  version: string;
  description?: string;
  memes: Meme[];
}

/** A meme as a registry resolves it: with its pack and a definite role. */
export interface ResolvedMeme extends Meme {
  role: MemeRole;
  pack: string;
}

/** One step in a flow. */
export interface MemeNode {
  /** Unique within the flow. */
  id: string;
  /** Meme id (a symbol is accepted when parsing and resolved to the id). */
  meme: string;
  /** Overrides the meme's label for this step, e.g. "Charge the card". */
  label?: string;
  /** Parameters for the verb. Strings may use ${inputs.x} and ${stepId.field}. */
  params?: Record<string, unknown>;
}

/** A connection: run `to` after `from`. */
export interface MemeEdge {
  from: string;
  to: string;
  /** For a choice (🔀, 🔁, or any step with several next steps): which outcome this edge is. */
  when?: string;
  /** Taken only when `from` fails. Edges into 🤯 are error edges automatically. */
  onError?: boolean;
}

export const MEME_FORMAT = "openverb-meme";
export const MEME_FORMAT_VERSION = 1;

export interface MemeFlow {
  format: typeof MEME_FORMAT;
  version: typeof MEME_FORMAT_VERSION;
  name?: string;
  description?: string;
  /** Packs the flow uses, e.g. ["core"]. Informational. */
  packs?: string[];
  nodes: MemeNode[];
  edges: MemeEdge[];
}

export interface FlowIssue {
  level: "error" | "warning";
  message: string;
  /** The step the issue is about, when there is one. */
  node?: string;
  /** Line number, when parsing text. */
  line?: number;
}
