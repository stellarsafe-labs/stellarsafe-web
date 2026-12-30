import spec from "@/lib/contract/spec/treasury.json";

/** Renders the contract's own interface description, copied unchanged from the pinned release. */

type Type = string | { [kind: string]: unknown };
interface Named {
  name: string;
  doc: string;
}
interface Param extends Named {
  type: Type;
}
interface Fn extends Named {
  inputs: Param[];
  outputs: Type[];
}
interface Case extends Named {
  type?: Type[];
  value?: number;
}

const entries = spec as unknown as Record<string, unknown>[];
const all = <T>(kind: string) => entries.flatMap((e) => (kind in e ? [e[kind] as T] : []));

function typeText(type: Type): string {
  if (typeof type === "string") {
    const simple: Record<string, string> = { address: "Address", string: "String", void: "()" };
    return simple[type] ?? type;
  }
  const [[kind, detail]] = Object.entries(type) as [string, Record<string, Type>][];
  switch (kind) {
    case "udt":
      return detail.name as string;
    case "option":
      return `Option<${typeText(detail.value_type)}>`;
    case "vec":
      return `Vec<${typeText(detail.element_type)}>`;
    case "map":
      return `Map<${typeText(detail.key_type)}, ${typeText(detail.value_type)}>`;
    case "bytes_n":
      return `BytesN<${String(detail.n)}>`;
    case "result":
      return `Result<${typeText(detail.ok_type)}, ${typeText(detail.error_type)}>`;
    default:
      throw new Error(`Unknown type in the contract spec: ${kind}`);
  }
}

/** The spec writes line breaks in its comments as a backslash and an n. */
const lines = (doc: string) => doc.split(/\\n|\n/);

const comment = (doc: string, indent = "") =>
  doc
    ? `${lines(doc)
        .map((l) => `${indent}/// ${l}`.trimEnd())
        .join("\n")}\n`
    : "";

function functionText({ name, doc, inputs, outputs }: Fn): string {
  const params = inputs.map((p) => `${p.name}: ${typeText(p.type)}`);
  const oneLine = `${name}(${params.join(", ")})`;
  const signature = oneLine.length <= 90 ? oneLine : `${name}(\n${params.map((p) => `  ${p},\n`).join("")})`;
  return `${comment(doc)}${signature}${outputs.length ? ` -> ${typeText(outputs[0])}` : ""}`;
}

/** Functions that change something. All others only read. */
export const WRITES = [
  "propose",
  "propose_payment",
  "approve",
  "revoke_approval",
  "execute",
  "cancel",
  "pause",
  "deposit",
  "prune_proposals",
  "migrate",
];

const functions = all<Fn>("function_v0");
export const functionNames = functions.map((f) => f.name);
const pick = (names: string[]) => names.map((n) => functionText(functions.find((f) => f.name === n)!)).join("\n\n");

export const constructorText = pick(["__constructor"]);
export const writesText = pick(WRITES);
export const readsText = pick(functionNames.filter((n) => n !== "__constructor" && !WRITES.includes(n)));

export const typesText = [
  ...all<Named & { cases: Record<string, Case>[] }>("udt_union_v0").map(
    (u) =>
      `${comment(u.doc)}enum ${u.name} {\n${u.cases
        .map((c) => Object.values(c)[0])
        .map((c) => `${comment(c.doc, "  ")}  ${c.name}${c.type ? `(${c.type.map(typeText).join(", ")})` : ""},\n`)
        .join("")}}`,
  ),
  ...all<Named & { fields: Param[] }>("udt_struct_v0").map(
    (s) =>
      `${comment(s.doc)}struct ${s.name} {\n${s.fields
        .map((f) => `${comment(f.doc, "  ")}  ${f.name}: ${typeText(f.type)},\n`)
        .join("")}}`,
  ),
  ...all<Named & { cases: Case[] }>("udt_enum_v0").map(
    (e) =>
      `${comment(e.doc)}enum ${e.name} {\n${e.cases.map((c) => `${comment(c.doc, "  ")}  ${c.name} = ${c.value},\n`).join("")}}`,
  ),
].join("\n\n");

const [errorEnum] = all<Named & { cases: Case[] }>("udt_error_enum_v0");
export const errors = errorEnum.cases.map((c) => ({ code: c.value!, name: c.name, doc: lines(c.doc).join(" ") }));

export const events = all<Named & { prefix_topics: string[]; params: (Param & { location: string })[] }>(
  "event_v0",
).map((e) => ({
  name: e.prefix_topics[0],
  topics: e.params.filter((p) => p.location === "topic_list").map((p) => p.name),
  data: e.params.filter((p) => p.location !== "topic_list").map((p) => p.name),
}));
