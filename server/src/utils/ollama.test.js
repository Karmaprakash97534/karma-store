"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getOllamaConfig,
  generateTestSuggestions,
  MAX_REQUIREMENT_LENGTH
} = require("./ollama");

test("defaults to a local Ollama instance and llama3.2", () => {
  const previousUrl = process.env.OLLAMA_BASE_URL;
  const previousModel = process.env.OLLAMA_MODEL;
  delete process.env.OLLAMA_BASE_URL;
  delete process.env.OLLAMA_MODEL;
  try {
    assert.deepEqual(getOllamaConfig(), {
      baseUrl: "http://127.0.0.1:11434",
      model: "llama3.2",
      timeoutMs: 60000
    });
  } finally {
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
    if (previousModel === undefined) delete process.env.OLLAMA_MODEL;
    else process.env.OLLAMA_MODEL = previousModel;
  }
});

test("rejects non-loopback Ollama URLs to prevent server-side request forgery", () => {
  const previousUrl = process.env.OLLAMA_BASE_URL;
  process.env.OLLAMA_BASE_URL = "http://example.com:11434";
  try {
    assert.throws(() => getOllamaConfig(), /localhost/);
  } finally {
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});

test("validates module and requirement before contacting Ollama", async () => {
  await assert.rejects(
    generateTestSuggestions({ module: "unknown", requirement: "Login" }),
    { statusCode: 400 }
  );
  await assert.rejects(
    generateTestSuggestions({ module: "order", requirement: " " }),
    { statusCode: 400 }
  );
  await assert.rejects(
    generateTestSuggestions({ module: "order", requirement: "x".repeat(MAX_REQUIREMENT_LENGTH + 1) }),
    { statusCode: 400 }
  );
});
