import { describe, expect, it } from "vitest";
import { checkPack, corePack, createRegistry, filesystemPack, parseFlow, toText, type MemePack } from "../src";

const registry = createRegistry(corePack, filesystemPack);

describe("packs and registry", () => {
  it("the built-in packs are valid and don't clash", () => {
    expect(checkPack(corePack)).toEqual([]);
    expect(checkPack(filesystemPack)).toEqual([]);
    expect(registry.conflicts).toEqual([]);
  });

  it("the core pack has the spec's 22 memes with the agreed verbs", () => {
    expect(corePack.memes).toHaveLength(22);
    const verb = (s: string) => registry.get(s)?.verb;
    expect([verb("💳"), verb("📨"), verb("🧠"), verb("📡"), verb("💤"), verb("🔀")]).toEqual(["payment.charge", "email.send", "ai.generate", "http.request", "flow.wait", "flow.branch"]);
  });

  it("finds memes by id, symbol, alias, and with or without the emoji variation selector", () => {
    expect(registry.get("pay")?.symbol).toBe("💳");
    expect(registry.get("🔄")?.id).toBe("loop");
    expect(registry.get("🗃")?.id).toBe("files"); // typed without U+FE0F
    expect(registry.get("🗃️")?.id).toBe("files");
    expect(registry.byVerb("file.move")?.symbol).toBe("🚚");
  });

  it("refuses broken packs and reports clashes between packs", () => {
    const bad: MemePack = { id: "Bad Pack", name: "x", version: "1", memes: [{ id: "a", symbol: "", label: "", verb: "nope" }] };
    expect(() => createRegistry(bad)).toThrow(/Invalid meme pack/);
    const clash: MemePack = { id: "clash", name: "Clash", version: "1.0.0", memes: [{ id: "cash", symbol: "💳", label: "Cash", verb: "payment.cash" }] };
    const r = createRegistry(corePack, clash);
    expect(r.conflicts[0]).toMatch(/💳/);
    expect(r.get("💳")?.id).toBe("pay"); // the first pack keeps it
    expect(r.get("cash")?.verb).toBe("payment.cash"); // still reachable by id
    expect(checkPack({ id: "p", name: "P", version: "1", memes: [null as any] })).toEqual(['pack "p": every meme must be an object']);
  });
});

describe("parsing text", () => {
  it("a name: or description: line may contain an arrow", () => {
    const { flow } = parseFlow("name: Form -> Success\ndescription: 🧾 → 🎉\n🧾 → 🎉", registry);
    expect(flow.name).toBe("Form -> Success");
    expect(flow.description).toBe("🧾 → 🎉");
    expect(flow.nodes.map((n) => n.id)).toEqual(["form", "success"]);
  });

  it("reads the spec's checkout example", () => {
    const { flow, issues } = parseFlow("name: Stripe checkout\n🧾 → 👍 → 🔑 → 💳 → 🎉\n🔑 → 😡\n💳 → 🤯\n", registry);
    expect(issues).toEqual([]);
    expect(flow.name).toBe("Stripe checkout");
    expect(flow.nodes.map((n) => n.meme)).toEqual(["form", "button", "auth", "pay", "success", "denied", "error"]);
    expect(flow.edges).toHaveLength(6);
    expect(flow.edges.find((e) => e.to === "error")).toMatchObject({ from: "pay", onError: true });
  });

  it("supports ids, ->, labels, named choices, #names and comments", () => {
    const text = [
      "// a comment",
      "# also a comment",
      'listen -> 🧠#sort "Sort by type" -> 🔀',
      "🔀 →[images] 🚚 → 🎉",
      "🔀 →[other] 🧠#summary → 🎉",
    ].join("\n");
    const { flow, issues } = parseFlow(text, registry);
    expect(issues).toEqual([]);
    expect(flow.nodes.map((n) => n.id)).toEqual(["listen", "ai-sort", "switch", "move", "success", "ai-summary"]);
    expect(flow.nodes.find((n) => n.id === "ai-sort")?.label).toBe("Sort by type");
    expect(flow.edges.filter((e) => e.from === "switch").map((e) => e.when)).toEqual(["images", "other"]);
  });

  it("the same symbol on two lines is the same step (that's how loops are drawn)", () => {
    const { flow } = parseFlow("📡 → 🔁 → 📡\n🔁 → 🎉", registry);
    expect(flow.nodes.map((n) => n.id)).toEqual(["api", "loop", "success"]);
    expect(flow.edges).toEqual([
      { from: "api", to: "loop" },
      { from: "loop", to: "api" },
      { from: "loop", to: "success" },
    ]);
  });

  it("keeps unknown memes as written (checkFlow reports them)", () => {
    expect(parseFlow("🦄 → 🎉", registry).flow.nodes[0].meme).toBe("🦄");
  });
});

describe("parsing JSON", () => {
  it("reads the spec v0.1 JSON format", () => {
    const spec = {
      version: "0.1",
      flowName: "Stripe Checkout",
      nodes: [
        { id: "1", meme: "🧾", type: "Form" },
        { id: "2", meme: "👍", type: "Button" },
        { id: "3", meme: "🔑", type: "Authentication" },
        { id: "4", meme: "💳", type: "Stripe Payment" },
        { id: "5", meme: "🎉", type: "Success Screen" },
      ],
      connections: [["1", "2"], ["2", "3"], ["3", "4"], ["4", "5"]],
    };
    const { flow, issues } = parseFlow(spec, registry);
    expect(issues).toEqual([]);
    expect(flow.name).toBe("Stripe Checkout");
    expect(flow.nodes.map((n) => n.meme)).toEqual(["form", "button", "auth", "pay", "success"]);
    expect(flow.nodes[3].label).toBe("Stripe Payment"); // the spec's type, kept as the label
    expect(flow.edges[0]).toEqual({ from: "1", to: "2" });
  });

  it("reads a node-graph editor's flow by each node's emoji icon", () => {
    const canvas = {
      nodes: [
        { id: "a", type: "auth", data: { label: "Sign in", icon: "🔑" } },
        { id: "b", type: "end", data: { label: "Done", icon: "🎉" } },
      ],
      connections: [{ id: "c1", source: "a", target: "b" }],
    };
    const { flow } = parseFlow(JSON.stringify(canvas), registry);
    expect(flow.nodes.map((n) => [n.meme, n.label])).toEqual([["auth", "Sign in"], ["success", "Done"]]);
    expect(flow.edges).toEqual([{ from: "a", to: "b" }]);
  });

  it("reports duplicate ids and bad JSON", () => {
    expect(parseFlow({ nodes: [{ id: "1", meme: "🎉" }, { id: "1", meme: "🎉" }], edges: [] }, registry).issues[0].message).toMatch(/share the id/);
    expect(parseFlow("{ nope", registry).issues[0].message).toMatch(/Not valid JSON/);
  });
});

describe("toText", () => {
  it("round-trips: text → flow → text → flow gives the same steps and connections", () => {
    const original = parseFlow('name: Checkout\n🧾 → 👍 → 🔑 → 💳 "Charge card" → 🎉\n🔑 → 😡\n💳 → 🤯\n📡 → 🔁 → 📡\n🔁 →[done] 🎉', registry).flow;
    const text = toText(original, registry);
    expect(text).toContain('🧾 → 👍 → 🔑 → 💳 "Charge card" → 🎉');
    const again = parseFlow(text, registry).flow;
    expect(again.nodes).toEqual(original.nodes);
    expect(new Set(again.edges.map((e) => JSON.stringify(e)))).toEqual(new Set(original.edges.map((e) => JSON.stringify(e))));
  });
});
