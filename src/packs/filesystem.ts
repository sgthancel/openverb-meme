import type { MemePack } from "../types";

/**
 * Filesystem memes for the foldercopilot.fs verb library (FolderCopilot automations and .ov files).
 * There is deliberately no delete meme: these flows add and organize, they never remove.
 */
export const filesystemPack: MemePack = {
  id: "filesystem",
  name: "Filesystem",
  version: "0.1.0",
  description: "Folder and file actions from the foldercopilot.fs OpenVerb library.",
  memes: [
    { id: "list-folder", symbol: "📂", label: "List folder", verb: "directory.list", params: { path: { type: "string", required: true } } },
    { id: "inspect-folder", symbol: "🔬", label: "Inspect folder", verb: "directory.inspect", params: { path: { type: "string", required: true } } },
    { id: "find-files", symbol: "🔎", label: "Find files", verb: "file.find", params: { root: { type: "string", required: true }, pattern: { type: "string", required: true } } },
    { id: "pick-files", symbol: "🎯", label: "AI picks files", verb: "file.select", description: "Pick files by meaning, e.g. 'the signed contract'.", params: { root: { type: "string", required: true }, describe: { type: "string", required: true } } },
    { id: "read-file", symbol: "👓", label: "Read file", verb: "file.read", params: { path: { type: "string", required: true } } },
    { id: "new-folder", symbol: "📁", label: "New folder", verb: "folder.create", params: { path: { type: "string", required: true } } },
    { id: "copy", symbol: "📋", label: "Copy", verb: "file.copy", params: { source: { type: "string", required: true }, destination: { type: "string", required: true } } },
    { id: "copy-folder", symbol: "🗂️", label: "Copy folder", verb: "folder.copy", params: { source: { type: "string", required: true }, destination: { type: "string", required: true } } },
    { id: "move", symbol: "🚚", label: "Move", verb: "file.move", params: { source: { type: "string", required: true }, destination: { type: "string", required: true } } },
    { id: "rename", symbol: "🏷️", label: "Rename", verb: "file.rename", params: { path: { type: "string", required: true }, new_name: { type: "string", required: true } } },
    { id: "write", symbol: "✍️", label: "Write file", verb: "file.write", params: { path: { type: "string", required: true }, content: { type: "string" } } },
  ],
};
