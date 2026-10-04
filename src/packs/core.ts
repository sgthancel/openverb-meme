import type { MemePack } from "../types";

/**
 * The core pack: the symbol table from the Meme Coding Specification v0.1, mapped to OpenVerb
 * verbs. Apps implement the verbs they support; the flow verbs (flow.*) are handled by runFlow.
 */
export const corePack: MemePack = {
  id: "core",
  name: "Meme Coding core",
  version: "0.1.0",
  description: "The core symbol table from the Meme Coding Specification v0.1.",
  memes: [
    { id: "form", symbol: "🧾", label: "Form", verb: "ui.form.collect", description: "Collect input from a user." },
    { id: "button", symbol: "👍", label: "Button", verb: "ui.button.press", description: "Trigger an action." },
    { id: "auth", symbol: "🔑", label: "Authentication", verb: "auth.verify", description: "Validate identity or session." },
    {
      id: "pay",
      symbol: "💳",
      label: "Payment",
      verb: "payment.charge",
      description: "Charge the user or process a checkout.",
      params: { amount: { type: "number", description: "Amount to charge" }, currency: { type: "string" } },
    },
    { id: "success", symbol: "🎉", label: "Success", verb: "flow.succeed", role: "success", description: "End the flow with a positive result." },
    { id: "denied", symbol: "😡", label: "Access denied", verb: "flow.deny", role: "denied", description: "End the flow: unauthorized or refused." },
    { id: "error", symbol: "🤯", label: "Error", verb: "flow.fail", role: "error", description: "End the flow with a failure; catches errors from the step before it." },
    {
      id: "ai",
      symbol: "🧠",
      label: "AI",
      verb: "ai.generate",
      description: "Call an AI model to transform or generate data.",
      params: { prompt: { type: "string", description: "What to ask the model" } },
    },
    {
      id: "api",
      symbol: "📡",
      label: "API call",
      verb: "http.request",
      description: "Fetch or send data to a remote service.",
      params: { url: { type: "string", required: true }, method: { type: "string" } },
    },
    {
      id: "email",
      symbol: "📨",
      label: "Email",
      verb: "email.send",
      description: "Send a transactional or marketing email.",
      params: { to: { type: "string" }, subject: { type: "string" } },
    },
    { id: "database", symbol: "🧱", label: "Database", verb: "db.query", description: "Create, read, update or delete records." },
    { id: "loop", symbol: "🔁", aliases: ["🔄"], label: "Loop", verb: "flow.repeat", role: "loop", description: "Repeat until a condition is met." },
    { id: "switch", symbol: "🔀", label: "Switch", verb: "flow.branch", role: "branch", description: "Choose one of several next steps." },
    {
      id: "wait",
      symbol: "💤",
      label: "Wait",
      verb: "flow.wait",
      description: "Pause for a given time.",
      params: { ms: { type: "number", description: "Milliseconds" }, seconds: { type: "number" } },
    },
    { id: "listen", symbol: "👀", label: "Listener", verb: "event.listen", role: "trigger", description: "Start when an event is observed." },
    { id: "files", symbol: "🗃️", label: "File storage", verb: "file.store", description: "Upload or read stored files." },
    { id: "webhook", symbol: "🌐", label: "Webhook", verb: "webhook.send", description: "Send an outgoing webhook." },
    { id: "fade", symbol: "👻", label: "Fade", verb: "ui.animate.fade", description: "Fade animation or visual effect." },
    { id: "animate", symbol: "🎬", label: "Animation", verb: "ui.animate", description: "Any animation block." },
    { id: "analytics", symbol: "📊", label: "Analytics", verb: "analytics.track", description: "Track what users do." },
    { id: "logout", symbol: "🚪", label: "Logout", verb: "auth.logout", description: "End the session." },
    { id: "custom", symbol: "🛠️", label: "Custom", verb: "custom.run", description: "Developer-defined logic block." },
  ],
};
