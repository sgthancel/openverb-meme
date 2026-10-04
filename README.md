# @openverb/meme

**Meme Coding for OpenVerb.** Memes and emojis as a visual language for OpenVerb actions.

```
🧾 → 👍 → 🔑 → 💳 → 🎉
🔑 → 😡
💳 → 🤯
```

That's a checkout flow: collect a form, press a button, sign in, take payment, succeed. If sign-in is refused it ends at 😡; if the payment fails, 🤯 catches it. Kids read it, seniors read it, and AIs read it.

OpenVerb is the execution standard; the memes are how people (and AIs) read and write it. Every meme stands for an OpenVerb verb (💳 = `payment.charge`), so a meme flow can be:

- **parsed** from arrow text, JSON, or a node-graph editor,
- **checked** against the Meme Coding grammar,
- **compiled** to an OpenVerb `.ov` document, and read back from one,
- **run** on any OpenVerb executor.

```bash
npm install @openverb/meme
```

## Quick start

```ts
import { createRegistry, corePack, parseFlow, checkFlow, toOv, runFlow } from "@openverb/meme";

const memes = createRegistry(corePack);

const { flow } = parseFlow(`
name: Welcome email
🧾 → 🧠 → 📨 → 🎉
📨 → 🤯
`, memes);

checkFlow(flow, memes);        // { ok: true, issues: [] }
toOv(flow, memes).text;         // an OpenVerb .ov document (YAML)

await runFlow(flow, memes, { executor });  // run it with your OpenVerb executor
```

## Writing flows

One chain per line. A step is a symbol or a meme id.

| Write | Means |
|---|---|
| `🧾 → 👍 → 🎉` or `form -> button -> success` | run in order |
| `🔑 → 💳` and `🔑 → 😡` on two lines | a branch: two ways out of 🔑 |
| `🔀 →[paid] 🎉` | a named choice |
| `📡 → 🔁 → 📡` | a loop (the same symbol twice is the same step) |
| `💳 → 🤯` | 🤯 catches 💳's failures |
| `🧠#summary` | a second, separate 🧠 step |
| `💳 "Charge card"` | rename a step |
| `name: My flow` | the flow's name |
| `// comment` | ignored |

Every path ends in **🎉** (success), **😡** (denied) or **🤯** (error). Anything that repeats goes through **🔁**.

Flows can also be JSON: this package's format, the [Meme Coding spec v0.1](./SPEC.md) format (`nodes` + `connections`), or a canvas editor's graph (a node's emoji `icon` is used as its meme).

## Running flows

`runFlow` walks the flow. Action memes go to your executor; flow memes are handled for you:

- **🔀 / 🔁** choose a way out: through your `choose` callback, or a step can return `{ choice: "name" }`;
- **💤** waits (`params: { seconds: 5 }`);
- **🎉 😡 🤯** end the run with that outcome;
- a failing step follows its 🤯 connection, or the run ends as `error`.

Step params can use `${inputs.x}` and earlier results: `${form.email}`.

Any OpenVerb executor works, including `createExecutor` from [`openverb`](https://www.npmjs.com/package/openverb):

```ts
import { createExecutor } from "openverb";
import { corePack, packToVerbLibrary } from "@openverb/meme";

const executor = createExecutor(packToVerbLibrary(corePack));
executor.register("email.send", async (params) => ({ verb: "email.send", status: "success", data: await sendEmail(params) }));
```

Without an executor, `runFlow` does a dry run.

## .ov files

```ts
const { text } = toOv(flow, memes);       // write organize-downloads.ov
const { flow } = fromOv(text, memes);     // read it back, exactly
```

`toOv` lists every step as an ordinary OpenVerb action (steps behind a choice or error get a `condition`), so any OpenVerb tool can read it. The full graph is kept in `metadata.meme`, so the same `.ov` file can be shown as memes, nodes, JSON or plain language without changing what runs.

`fromOv` also reads `.ov` files that weren't made with memes, such as FolderCopilot automations, matching each action's verb to a meme.

## Meme packs

A meme is a stable id, a symbol, a label and a verb:

```ts
{ id: "pay", symbol: "💳", label: "Payment", verb: "payment.charge" }
```

Flows store the **id**, never the emoji, so different packs can draw the same action differently.

| Pack | Memes |
|---|---|
| `corePack` | The 22 memes from the Meme Coding spec: 🧾 👍 🔑 💳 🎉 😡 🤯 🧠 📡 📨 🧱 🔁 🔀 💤 👀 🗃️ 🌐 👻 🎬 📊 🚪 🛠️ |
| `filesystemPack` | Folder and file actions from the `foldercopilot.fs` library: 📂 🔬 🔎 🎯 👓 📁 📋 🗂️ 🚚 🏷️ ✍️ (no delete, on purpose) |

Make your own with `definePack`, and load several: `createRegistry(corePack, filesystemPack, myPack)`. If two packs claim the same symbol, the first keeps it and `registry.conflicts` says so.

### Core verbs

| Meme | Verb | | Meme | Verb |
|---|---|---|---|---|
| 🧾 Form | `ui.form.collect` | | 🔁 Loop | `flow.repeat` |
| 👍 Button | `ui.button.press` | | 🔀 Switch | `flow.branch` |
| 🔑 Authentication | `auth.verify` | | 💤 Wait | `flow.wait` |
| 💳 Payment | `payment.charge` | | 👀 Listener | `event.listen` |
| 🎉 Success | `flow.succeed` | | 🗃️ File storage | `file.store` |
| 😡 Access denied | `flow.deny` | | 🌐 Webhook | `webhook.send` |
| 🤯 Error | `flow.fail` | | 👻 Fade | `ui.animate.fade` |
| 🧠 AI | `ai.generate` | | 🎬 Animation | `ui.animate` |
| 📡 API call | `http.request` | | 📊 Analytics | `analytics.track` |
| 📨 Email | `email.send` | | 🚪 Logout | `auth.logout` |
| 🧱 Database | `db.query` | | 🛠️ Custom | `custom.run` |

## API

| Function | What it does |
|---|---|
| `createRegistry(...packs)` | Look memes up by id, symbol or verb |
| `parseFlow(input, registry)` | Text, JSON or object → `{ flow, issues }` |
| `toText(flow, registry)` | Flow → arrow text |
| `checkFlow(flow, registry, { availableVerbs })` | Grammar check → `{ ok, issues }` |
| `toOv(flow, registry)` | Flow → `{ doc, text }` (.ov) |
| `fromOv(input, registry)` | .ov → `{ flow, issues }` |
| `runFlow(flow, registry, options)` | Run → `{ outcome, steps, endedAt }` |
| `packToVerbLibrary(pack)` | Pack → OpenVerb verb library |

## License

MIT
