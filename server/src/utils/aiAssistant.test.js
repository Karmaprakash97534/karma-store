"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_MESSAGE_LENGTH,
  validateAssistantMessage,
  buildCatalogueQuery,
  buildAssistantInput,
  extractResponseText,
} = require("./aiAssistant");

test("validates and trims customer messages", () => {
  assert.deepEqual(validateAssistantMessage("  Need running shoes  "), { value: "Need running shoes" });
  assert.match(validateAssistantMessage(" ").error, /enter a question/i);
  assert.match(validateAssistantMessage(42).error, /must be text/i);
  assert.match(validateAssistantMessage("x".repeat(MAX_MESSAGE_LENGTH + 1)).error, /characters or fewer/i);
});

test("catalogue query escapes regex metacharacters and limits terms", () => {
  const query = buildCatalogueQuery("shoes (.*) shoes");
  assert.ok(query.$or.length <= 32);
  assert.ok(query.$or.every((clause) => clause.name instanceof RegExp ||
    clause.category instanceof RegExp || clause.brand instanceof RegExp || clause.description instanceof RegExp));
  assert.deepEqual(buildCatalogueQuery("!?"), {});
});

test("assistant context contains only selected catalogue fields and safety rules", () => {
  const input = buildAssistantInput("Find a shirt", [{
    name: "Cotton Shirt", category: "Fashion", brand: "KARVIO",
    price: 499, stock: 4, description: "Soft cotton", sizes: ["M", "L"],
    adminNote: "must not be included",
  }]);
  assert.match(input, /Never invent products, prices/);
  assert.match(input, /Cotton Shirt/);
  assert.doesNotMatch(input, /must not be included/);
});

test("extracts Responses API output text", () => {
  assert.equal(extractResponseText({ output_text: "  Hello  " }), "Hello");
  assert.equal(extractResponseText({ output: [{ type: "message", content: [
    { type: "output_text", text: "Hello from response" },
  ] }] }), "Hello from response");
  assert.equal(extractResponseText({ output: [] }), "");
});
