# Meme Coding Specification v0.2

Status: Draft · Implementation: `@openverb/meme` · Supersedes v0.1 (FolderCopilot, 2025-11-15)

## 1. Overview

Meme Coding is a visual symbolic layer that maps widely recognizable memes and emojis to software actions. v0.2 makes it executable by defining every meme as an **OpenVerb verb**: OpenVerb is the execution standard; memes are how people and AI read and write it.

## 2. Memes

A meme has:

| Field | Example | Notes |
|---|---|---|
| `id` | `pay` | Stable; what flows store. Lowercase letters, numbers, dashes. |
| `symbol` | `💳` | How it looks. Packs may differ. Emoji match with or without U+FE0F. |
| `aliases` | `["🔄"]` | Other symbols for the same meme. |
| `label` | `Payment` | Always shown next to the symbol. |
| `verb` | `payment.charge` | The OpenVerb verb it stands for. |
| `role` | `action` | `action`, `trigger`, `branch`, `loop`, `success`, `denied`, `error`. |

Memes come in **packs** (`core`, `filesystem`, …). The core pack is the v0.1 symbol table (section 4 of v0.1) with these verbs: see README, "Core verbs".

## 3. Flows

A flow is a set of steps (`nodes`) and connections (`edges`):

```json
{
  "format": "openverb-meme",
  "version": 1,
  "name": "Stripe checkout",
  "nodes": [
    { "id": "form", "meme": "form" },
    { "id": "pay", "meme": "pay", "params": { "amount": "${inputs.amount}" } },
    { "id": "done", "meme": "success" },
    { "id": "oops", "meme": "error" }
  ],
  "edges": [
    { "from": "form", "to": "pay" },
    { "from": "pay", "to": "done" },
    { "from": "pay", "to": "oops", "onError": true }
  ]
}
```

- `when` names one way out of a choice.
- `onError` marks an edge taken only when `from` fails. An edge into an `error` meme without `when` is an error edge.
- Params may reference `${inputs.x}` and earlier steps' results, `${stepId.field}`.

The v0.1 JSON (`nodes` with `meme` symbols, `connections` as `[from, to]` pairs) is still accepted.

## 4. Text form

```
name: Stripe checkout
🧾 → 👍 → 🔑 → 💳 → 🎉
🔑 → 😡
💳 → 🤯
```

One chain per line; `->` equals `→`; identical tokens are the same step; `#name` makes a separate step of the same meme; `"label"` renames a step; `→[name]` names a choice; `//` and `# ` start comments; `name:` / `description:` set metadata.

## 5. Grammar (validity)

1. Every step is a known meme; every connection joins two steps.
2. The flow has a starting step (one with nothing before it).
3. Every non-ending step has a normal way out; error connections alone don't count.
4. Endings (🎉 success, 😡 denied, 🤯 error) have nothing after them, and the flow contains at least one.
5. Every cycle contains a 🔁 loop step.
6. Choices (🔀, 🔁) should name each way out; names are unique per step.
7. At most 500 steps.

## 6. Execution

Start at the starting step. For each step:

- **action / trigger:** run its verb with resolved params. On failure, follow its error connection; with none, the run ends with outcome `error`.
- **wait (`flow.wait`):** pause `ms`, or `seconds` × 1000.
- **branch / loop / several ways out:** choose by the host's `choose` callback, else by a `{ choice: "name" }` result (an action with several ways out uses its own result; a 🔀 / 🔁 uses the result of the action step run right before it), else a way out named `else`/`default`, else the first.
- **success / denied / error:** end with that outcome.

Hosts set a step limit (default 1000); exceeding it ends the run as `incomplete`.

## 7. .ov mapping

A flow compiles to an OpenVerb `.ov` document: `actions` lists every step in breadth-first order as `{ verb, params, returns: <step id>, description: "<symbol> <label>" }`. Steps reached only through named choices or errors get a `condition` (`${switch.choice} == "paid"`, `${pay.failed}`). The full flow is stored in `metadata.meme` so it can be restored exactly. A `.ov` without `metadata.meme` is read as a chain, matching verbs to memes.

## 8. Roadmap

- Packs: `@openverb/meme-filesystem`, `-dev`, `-gis`, `-crm`
- Subflows as a single meme (v0.1 principle 3.4)
- Meme ↔ natural language translation
- Visual editor components

## License

This specification may be publicly referenced, extended, and implemented with attribution to FolderCopilot / OpenVerb.
