export type JsonSchema = {
  type?: string;
  format?: string;
  const?: unknown;
  enum?: unknown[];
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: JsonSchema | boolean;
};

function literal(value: unknown): string {
  return JSON.stringify(value);
}

function objectShape(schema: JsonSchema, indent: string): string {
  const inner = `${indent}  `;
  const fields = Object.entries(schema.properties ?? {}).map(([name, value]) => {
    const optional = schema.required?.includes(name) ? "" : "?";
    return `${inner}${name}${optional}: ${describeSchema(value, inner)}`;
  });
  if (fields.length > 0) return `{\n${fields.join("\n")}\n${indent}}`;
  const values = schema.additionalProperties;
  return typeof values === "object" ? `{ [key]: ${describeSchema(values, indent)} }` : "object";
}

export function describeSchema(schema: JsonSchema, indent = ""): string {
  const union = schema.anyOf ?? schema.oneOf;
  if (union) return union.map((option) => describeSchema(option, indent)).join(" | ");
  if (schema.const !== undefined) return literal(schema.const);
  if (schema.enum) return schema.enum.map(literal).join(" | ");
  if (schema.type === "object") return objectShape(schema, indent);
  if (schema.type === "array") return `${describeSchema(schema.items ?? {}, indent)}[]`;
  const format = schema.format ? ` (${schema.format})` : "";
  return `${schema.type ?? "any"}${format}`;
}
