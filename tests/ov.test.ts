import { describe, expect, it } from "vitest";
import { parseOV } from "@openverb/format";
import { corePack, createRegistry, filesystemPack, fromOv, parseFlow, toOv } from "../src";

const registry = createRegistry(corePack, filesystemPack);

describe(".ov compile and decompile", () => {
  const checkout = parseFlow("name: Checkout\n🧾 → 👍 → 🔑 → 💳 → 🎉\n🔑 → 😡\n💳 → 🤯", registry).flow;
  checkout.nodes.find((n) => n.id === "pay")!.params = { amount: "${inputs.amount}", currency: "usd" };

  it("compiles to a .ov document OpenVerb's own parser accepts", () => {
    const { text, doc } = toOv(checkout, registry);
    const parsed = parseOV(text);
    expect(parsed.name).toBe("Checkout");
    expect(parsed.actions.map((a) => a.verb)).toEqual(["ui.form.collect", "ui.button.press", "auth.verify", "payment.charge", "flow.deny", "flow.succeed", "flow.fail"]);
    expect(doc.inputs).toEqual({ amount: { type: "string" } });
    expect(parsed.actions.find((a) => a.verb === "flow.fail")?.condition).toBe("${pay.failed}");
    expect(parsed.actions.find((a) => a.verb === "payment.charge")?.description).toBe("💳 Payment");
  });

  it("writes plain YAML (no &anchors) and doesn't share objects with the flow", () => {
    const { text, doc } = toOv(checkout, registry);
    expect(text).not.toMatch(/[&*]a\d/);
    expect(text.match(/amount: \$\{inputs\.amount\}/g)).toHaveLength(2); // in actions and in metadata.meme
    (doc.actions.find((a) => a.verb === "payment.charge")!.params as any).currency = "eur";
    doc.metadata!.meme.nodes[0].label = "changed";
    expect(checkout.nodes.find((n) => n.id === "pay")!.params!.currency).toBe("usd");
    expect(checkout.nodes[0].label).toBeUndefined();
  });

  it("named choices become conditions", () => {
    const { doc } = toOv(parseFlow("🧾 → 🔀 →[yes] 🎉\n🔀 →[no] 😡", registry).flow, registry);
    expect(doc.actions.find((a) => a.verb === "flow.deny")?.condition).toBe('${switch.choice} == "no"');
  });

  it("round-trips exactly through .ov", () => {
    const { text } = toOv(checkout, registry);
    const back = fromOv(text, registry);
    expect(back.issues).toEqual([]);
    expect(back.flow.nodes).toEqual(checkout.nodes);
    expect(back.flow.edges).toEqual(checkout.edges);
    expect(back.flow.name).toBe("Checkout");
  });

  it("reads an ordinary .ov (a FolderCopilot automation) as a meme chain", () => {
    const ov = `version: "1.0"
name: Client Handoff Package
actions:
  - verb: file.select
    params: { root: "\${inputs.project}", describe: the signed agreement }
    returns: agreement
  - verb: folder.create
    params: { path: "\${inputs.project}/Handoff" }
  - verb: file.copy
    params: { source: "\${agreement}", destination: "\${inputs.project}/Handoff/" }
`;
    const { flow, issues } = fromOv(ov, registry);
    expect(issues).toEqual([]);
    expect(flow.nodes.map((n) => registry.get(n.meme)?.symbol)).toEqual(["🎯", "📁", "📋", "🎉"]);
    expect(flow.nodes[0].id).toBe("agreement"); // uses the action's `returns` name
    expect(flow.edges).toHaveLength(3);
  });

  it("unknown verbs become 🛠️ Custom with a warning", () => {
    const { flow, issues } = fromOv({ version: "1.0", actions: [{ verb: "crm.contact.create" }] }, registry);
    expect(registry.get(flow.nodes[0].meme)?.symbol).toBe("🛠️");
    expect(flow.nodes[0].label).toBe("crm.contact.create");
    expect(issues[0].message).toMatch(/No meme for the verb/);
  });

  it("refuses things that aren't .ov", () => {
    expect(fromOv("just: yaml", registry).issues[0].message).toMatch(/no actions/);
  });
});
