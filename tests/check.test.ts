import { describe, expect, it } from "vitest";
import { checkFlow, corePack, createRegistry, filesystemPack, parseFlow } from "../src";

const registry = createRegistry(corePack, filesystemPack);
const check = (text: string, opts = {}) => checkFlow(parseFlow(text, registry).flow, registry, opts);
const messages = (text: string, opts = {}) => check(text, opts).issues.map((i) => `${i.level}: ${i.message}`);

describe("checkFlow: the Meme Coding grammar", () => {
  it("accepts the spec's checkout flow", () => {
    const r = check("🧾 → 👍 → 🔑 → 💳 → 🎉\n🔑 → 😡\n💳 → 🤯");
    expect(r.ok).toBe(true);
    expect(r.issues).toEqual([]);
  });

  it("every path must end in 🎉, 😡 or 🤯", () => {
    expect(messages("🧾 → 👍")).toContain("error: A flow must end in 🎉 Success, 😡 Access denied or 🤯 Error");
    expect(messages("🧾 → 👍")).toContain("error: 👍 Button goes nowhere. Connect it to the next step, or end it with 🎉, 😡 or 🤯.");
  });

  it("nothing can come after an ending", () => {
    expect(messages("🧾 → 🎉 → 📨")).toContain("error: 🎉 Success ends the flow, so nothing can come after it");
  });

  it("a step that only has an error handler still needs a normal next step", () => {
    expect(messages("💳 → 🤯")).toContain("error: 💳 Payment goes nowhere. Connect it to the next step, or end it with 🎉, 😡 or 🤯.");
  });

  it("repeating steps must go through 🔁", () => {
    expect(messages("🧾 → 📡 → 🧠 → 📡\n🧠 → 🎉").some((m) => m.startsWith("error: These steps repeat without a 🔁 Loop"))).toBe(true);
    expect(check("🧾 → 📡 → 🔁 → 📡\n🔁 →[done] 🎉").ok).toBe(true);
  });

  it("flags unknown memes, missing starts, unreachable steps and unnamed choices", () => {
    expect(messages("🦄 → 🎉")).toContain(`error: "🦄" isn't a known meme. Add the pack that defines it.`);
    const noStart = parseFlow("🔁 → 📡 → 🔁\n🔁 → 🎉", registry).flow;
    expect(checkFlow(noStart, registry).issues.some((i) => /no starting step/.test(i.message))).toBe(true);
    expect(messages("🧾 → 🎉\n📨 → 🎉")).toContain("warning: The flow starts in 2 places: 🧾 Form, 📨 Email");
    expect(messages("🧾 → 🔀 → 📨 → 🎉\n🔀 → 🎉")).toContain("warning: 🔀 Switch has 2 ways out; name each one (→[name]) so it's clear which to take");
    expect(messages("🧾 → 🔀 → 🎉")).toContain("warning: 🔀 Switch has only one way out, so there's nothing to choose");
  });

  it("warns about verbs the host app doesn't provide, and required params", () => {
    const msgs = messages("📁 → 💳 → 🎉", { availableVerbs: ["folder.create"] });
    expect(msgs).toContain("warning: 💳 Payment needs the verb payment.charge, which this app doesn't provide");
    expect(msgs).toContain(`warning: 📁 New folder needs "path"`);
  });

  it("checks connections point at real steps", () => {
    const flow = parseFlow("🧾 → 🎉", registry).flow;
    flow.edges.push({ from: "form", to: "ghost" });
    expect(checkFlow(flow, registry).issues.map((i) => i.message)).toContain(`A connection goes to "ghost", which isn't a step`);
  });
});
