import { describe, expect, it } from "vitest";
import { createExecutor } from "openverb";
import { corePack, createRegistry, packToVerbLibrary, parseFlow, runFlow, type ActionExecutor } from "../src";

const registry = createRegistry(corePack);
const flow = (text: string) => parseFlow(text, registry).flow;

/** A tiny executor that records calls and can be told to fail a verb. */
function fakeExecutor(failVerbs: string[] = [], data: Record<string, unknown> = {}) {
  const calls: Array<{ verb: string; params?: Record<string, unknown> }> = [];
  const executor: ActionExecutor = {
    execute(action) {
      calls.push(action);
      if (failVerbs.includes(action.verb)) return { verb: action.verb, status: "error", error_message: `${action.verb} declined` };
      return { verb: action.verb, status: "success", data: data[action.verb] ?? { ok: true } };
    },
  };
  return { executor, calls };
}

describe("runFlow", () => {
  const checkout = "🧾 → 👍 → 🔑 → 💳 → 🎉\n🔑 → 😡\n💳 → 🤯";

  it("runs the happy path to 🎉 and calls each verb in order", async () => {
    const { executor, calls } = fakeExecutor();
    const r = await runFlow(flow(checkout), registry, { executor, choose: () => "pay" });
    expect(r.outcome).toBe("success");
    expect(calls.map((c) => c.verb)).toEqual(["ui.form.collect", "ui.button.press", "auth.verify", "payment.charge"]);
    expect(r.steps.map((s) => s.meme)).toEqual(["form", "button", "auth", "pay", "success"]);
  });

  it("a failing step follows its 🤯 error handler", async () => {
    const { executor } = fakeExecutor(["payment.charge"]);
    const r = await runFlow(flow(checkout), registry, { executor, choose: () => "pay" });
    expect(r.outcome).toBe("error");
    expect(r.endedAt).toBe("error");
    expect(r.steps.find((s) => s.meme === "pay")).toMatchObject({ status: "error", error: "payment.charge declined" });
  });

  it("a failure with no handler ends the run as an error", async () => {
    const { executor } = fakeExecutor(["auth.verify"]);
    const r = await runFlow(flow(checkout), registry, { executor });
    expect(r).toMatchObject({ outcome: "error", endedAt: "auth", message: "auth.verify declined" });
  });

  it("choices: by the choose callback, or by a step returning { choice }", async () => {
    const denied = await runFlow(flow(checkout), registry, { executor: fakeExecutor().executor, choose: ({ options }) => options.find((o) => o === "denied")! });
    expect(denied.outcome).toBe("denied");
    const named = flow("🔑 → 🔀 →[admin] 🎉\n🔀 →[guest] 😡");
    const r = await runFlow(named, registry, { executor: fakeExecutor([], { "flow.branch": {} }).executor, choose: ({ options }) => (options.includes("guest") ? "guest" : options[0]) });
    expect(r.outcome).toBe("denied");
    expect(r.steps.find((s) => s.meme === "switch")?.chose).toBe("guest");
    const byData = await runFlow(flow("🧠 →[yes] 🎉\n🧠 →[no] 😡"), registry, { executor: fakeExecutor([], { "ai.generate": { choice: "no" } }).executor });
    expect(byData.outcome).toBe("denied");
  });

  it("a 🔀 chooses by the { choice } the step before it returned (the README's triage flow)", async () => {
    const triage = flow("👀 → 🧠 → 🔀 →[urgent] 📨 → 🎉\n          🔀 →[later] 🧱 → 🎉");
    for (const choice of ["urgent", "later"]) {
      const { executor, calls } = fakeExecutor([], { "ai.generate": { choice } });
      const r = await runFlow(triage, registry, { executor });
      expect(r.outcome).toBe("success");
      expect(r.steps.find((s) => s.meme === "switch")?.chose).toBe(choice);
      expect(calls.at(-1)?.verb).toBe(choice === "urgent" ? "email.send" : "db.query");
    }
    // A 🔀 doesn't pick up a choice from further back than the step right before it.
    const later = flow("🧠 → 📡 → 🔀 →[a] 🎉\n🔀 →[b] 😡");
    const r = await runFlow(later, registry, { executor: fakeExecutor([], { "ai.generate": { choice: "b" } }).executor });
    expect(r.outcome).toBe("success");
  });

  it("fills ${inputs.x} and ${step.field} in params", async () => {
    const f = flow("🧠 → 📨 → 🎉");
    f.nodes[0].params = { prompt: "Write a welcome for ${inputs.name}" };
    f.nodes[1].params = { to: "${inputs.email}", body: "${ai.text}" };
    const { executor, calls } = fakeExecutor([], { "ai.generate": { text: "Hello Ada!" } });
    await runFlow(f, registry, { executor, inputs: { name: "Ada", email: "ada@example.com" } });
    expect(calls[0].params).toEqual({ prompt: "Write a welcome for Ada" });
    expect(calls[1].params).toEqual({ to: "ada@example.com", body: "Hello Ada!" });
  });

  it("loops through 🔁 and stops at maxSteps if it never finishes", async () => {
    const loop = flow("🧾 → 📡 → 🔁 → 📡\n🔁 →[done] 🎉");
    let round = 0;
    const r = await runFlow(loop, registry, { executor: fakeExecutor().executor, choose: ({ options }) => (++round < 3 ? options.find((o) => o !== "done")! : "done") });
    expect(r.outcome).toBe("success");
    expect(r.steps.filter((s) => s.meme === "api")).toHaveLength(3);
    const endless = await runFlow(loop, registry, { executor: fakeExecutor().executor, choose: ({ options }) => options.find((o) => o !== "done")!, maxSteps: 20 });
    expect(endless).toMatchObject({ outcome: "incomplete", message: "Stopped after 20 steps" });
  });

  it("💤 waits without an executor, and a dry run needs no executor at all", async () => {
    const f = flow("💤 → 🎉");
    f.nodes[0].params = { seconds: 2 };
    const r = await runFlow(f, registry, { realWaits: false });
    expect(r.outcome).toBe("success");
    expect(r.steps[0].data).toEqual({ waited: 2000 });
  });

  it("won't run a flow that fails the checks", async () => {
    const r = await runFlow(flow("🧾 → 👍"), registry);
    expect(r.outcome).toBe("incomplete");
    expect(r.message).toMatch(/can't run/);
  });

  it("works with the real openverb executor and a verb library made from the pack", async () => {
    const executor = createExecutor(packToVerbLibrary(corePack));
    const sent: unknown[] = [];
    executor.register("email.send", async (params: any) => {
      sent.push(params);
      return { verb: "email.send", status: "success", data: { id: "msg_1" } };
    });
    executor.register("ui.form.collect", async () => ({ verb: "ui.form.collect", status: "success", data: { email: "ada@example.com" } }));
    const f = flow("🧾 → 📨 → 🎉");
    f.nodes[1].params = { to: "${form.email}", subject: "Welcome" };
    const r = await runFlow(f, registry, { executor });
    expect(r.outcome).toBe("success");
    expect(sent).toEqual([{ to: "ada@example.com", subject: "Welcome" }]);
    expect(packToVerbLibrary(corePack).verbs.some((v) => v.name.startsWith("flow."))).toBe(false);
  });
});
