import { describe, expect, it } from "vitest";
import { createExecutor } from "openverb";
import { checkFlow, corePack, createRegistry, parseFlow, packToVerbLibrary, runFlow, toOv } from "../src";

// The examples in README.md, as written there.
describe("README examples", () => {
  const memes = createRegistry(corePack);

  it("quick start: the welcome-email flow checks clean and compiles", () => {
    const { flow, issues } = parseFlow("\nname: Welcome email\n🧾 → 🧠 → 📨 → 🎉\n📨 → 🤯\n", memes);
    expect(issues).toEqual([]);
    expect(checkFlow(flow, memes)).toEqual({ ok: true, issues: [] });
    expect(toOv(flow, memes).text).toMatch(/^version: "1.0"\nname: Welcome email/);
  });

  it("the opening checkout flow checks clean", () => {
    expect(checkFlow(parseFlow("🧾 → 👍 → 🔑 → 💳 → 🎉\n🔑 → 😡\n💳 → 🤯", memes).flow, memes).ok).toBe(true);
  });

  it("createExecutor(packToVerbLibrary(corePack)) with a registered email.send handler", async () => {
    const executor = createExecutor(packToVerbLibrary(corePack));
    const sendEmail = async (params: Record<string, unknown>) => ({ sent: params.to });
    executor.register("email.send", async (params) => ({ verb: "email.send", status: "success", data: await sendEmail(params) }));
    const f = parseFlow("📨 → 🎉\n📨 → 🤯", memes).flow;
    f.nodes[0].params = { to: "${inputs.to}" };
    const r = await runFlow(f, memes, { executor, inputs: { to: "ada@example.com" } });
    expect(r.outcome).toBe("success");
    expect(r.steps[0].data).toEqual({ sent: "ada@example.com" });
  });
});
