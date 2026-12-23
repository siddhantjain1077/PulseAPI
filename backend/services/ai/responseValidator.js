const MAX_TEXT = 4000;
const MAX_ITEMS = 12;

const fail = (path, expected) => {
  const error = new Error(`AI response field ${path || "root"} should be ${expected}`);
  error.code = "INVALID_OUTPUT";
  throw error;
};

/**
 * Checks model output against the same JSON schema that was requested and returns a clean copy
 * holding only known fields. The provider enforces the schema too; this does not rely on it.
 */
const validateAgainstSchema = (schema, value, path = "") => {
  switch (schema.type) {
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) fail(path, "an object");
      return Object.fromEntries(
        Object.entries(schema.properties).map(([key, child]) => [key, validateAgainstSchema(child, value[key], path ? `${path}.${key}` : key)])
      );
    }
    case "array":
      if (!Array.isArray(value)) fail(path, "a list");
      return value.slice(0, MAX_ITEMS).map((item, index) => validateAgainstSchema(schema.items, item, `${path}[${index}]`));
    case "string":
      if (typeof value !== "string") fail(path, "text");
      if (schema.enum && !schema.enum.includes(value)) fail(path, `one of ${schema.enum.join(", ")}`);
      return value.trim().slice(0, MAX_TEXT);
    case "boolean":
      if (typeof value !== "boolean") fail(path, "true or false");
      return value;
    default:
      throw new Error(`Unsupported schema type ${schema.type}`);
  }
};

/**
 * Keeps only claims that cite records actually supplied to the model. This is what stops an
 * invented log or incident from being shown as evidence.
 */
const keepCited = (items, knownRefs) =>
  items
    .map((item) => ({ ...item, refs: [...new Set(item.refs)].filter((ref) => knownRefs.has(ref)) }))
    .filter((item) => item.refs.length > 0);

module.exports = { validateAgainstSchema, keepCited };
