/**
 * @openverb/meme: Meme Coding for OpenVerb.
 *
 * Memes are a visual language for OpenVerb actions. A flow like `🧾 → 👍 → 🔑 → 💳 → 🎉` can be
 * parsed, checked against the Meme Coding grammar, compiled to an OpenVerb .ov document, read back
 * from one, and run on any OpenVerb executor. OpenVerb is the execution standard; the memes are how
 * people (and AIs) read and write it.
 */
export * from "./types";
export { MemeRegistry, createRegistry, checkPack, normalizeSymbol, defineMeme, definePack } from "./registry";
export { parseFlow, emptyFlow, type ParseResult } from "./parse";
export { toText, stepToken } from "./format";
export { checkFlow, MAX_STEPS, type CheckOptions, type CheckResult } from "./validate";
export { toOv, fromOv, type OvAction, type OvDocument } from "./ov";
export { runFlow, resolveParams, type Action, type ActionExecutor, type ActionResult, type Choice, type RunOptions, type RunResult, type RunStep } from "./run";
export { packToVerbLibrary, type VerbLibrary } from "./library";
export { corePack } from "./packs/core";
export { filesystemPack } from "./packs/filesystem";
