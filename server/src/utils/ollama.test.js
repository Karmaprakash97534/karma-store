"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getOllamaConfig,
  checkOllamaHealth,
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


test("health check reports installed model metadata from Ollama", async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.OLLAMA_BASE_URL;
  const previousModel = process.env.OLLAMA_MODEL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  process.env.OLLAMA_MODEL = "llama3.2";
  global.fetch = async (url) => {
    assert.equal(url, "http://127.0.0.1:11434/api/tags");
    return { ok: true, json: async () => ({ models: [{ name: "llama3.2:latest" }] }) };
  };
  try {
    const status = await checkOllamaHealth();
    assert.equal(status.available, true);
    assert.equal(status.modelInstalled, true);
    assert.deepEqual(status.installedModels, ["llama3.2:latest"]);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
    if (previousModel === undefined) delete process.env.OLLAMA_MODEL;
    else process.env.OLLAMA_MODEL = previousModel;
  }
});

test("health check degrades safely when Ollama cannot be reached", async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.OLLAMA_BASE_URL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  global.fetch = async () => { throw new Error("connection refused"); };
  try {
    const status = await checkOllamaHealth();
    assert.equal(status.available, false);
    assert.match(status.reason, /not reachable/i);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});

test("generates normalized suggestions without claiming execution", async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.OLLAMA_BASE_URL;
  const previousModel = process.env.OLLAMA_MODEL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  process.env.OLLAMA_MODEL = "llama3.2";
  global.fetch = async (url, options) => {
    assert.equal(url, "http://127.0.0.1:11434/api/generate");
    const request = JSON.parse(options.body);
    assert.equal(request.stream, false);
    assert.equal(request.format, "json");
    return {
      ok: true,
      json: async () => ({
        response: JSON.stringify({
          testCases: [{
            title: "Reject out-of-stock order",
            preconditions: "Stock is zero",
            steps: ["Open product", "Attempt checkout"],
            expectedResult: "Order is rejected",
            priority: "high"
          }]
        })
      })
    };
  };
  try {
    const plan = await generateTestSuggestions({
      module: "order",
      requirement: "Prevent checkout when stock is unavailable"
    });
    assert.equal(plan.total, 1);
    assert.equal(plan.testCases[0].id, "OLLAMA-001");
    assert.equal(plan.testCases[0].status, "not-run");
    assert.equal(plan.testCases[0].generatedBy, "ollama");
    assert.equal(plan.executionPerformed, false);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
    if (previousModel === undefined) delete process.env.OLLAMA_MODEL;
    else process.env.OLLAMA_MODEL = previousModel;
  }
});

test("rejects malformed model output with a safe validation error", async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.OLLAMA_BASE_URL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ response: "not-json" })
  });
  try {
    await assert.rejects(
      generateTestSuggestions({ module: "product", requirement: "Validate product price" }),
      { statusCode: 502 }
    );
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});


test("normalizes null and primitive model entries without crashing", async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.OLLAMA_BASE_URL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ response: JSON.stringify({ testCases: [null, "unexpected"] }) })
  });
  try {
    const plan = await generateTestSuggestions({
      module: "product",
      requirement: "Validate product details"
    });
    assert.equal(plan.total, 2);
    assert.equal(plan.testCases[0].title, "Untitled suggestion");
    assert.equal(plan.testCases[1].title, "Untitled suggestion");
    assert.equal(plan.executionPerformed, false);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});


test("rejects non-string requirements before contacting Ollama", async () => {
  for (const requirement of [123, { text: "Check stock" }, ["invalid"], null]) {
    await assert.rejects(
      generateTestSuggestions({ module: "order", requirement }),
      { statusCode: 400 }
    );
  }
});

test("maps Ollama request timeouts to a safe 503 error", async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.OLLAMA_BASE_URL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  global.fetch = async () => {
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  };
  try {
    await assert.rejects(
      generateTestSuggestions({ module: "order", requirement: "Check stock" }),
      (error) => error.statusCode === 503 && /timed out/i.test(error.message)
    );
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});

test("rejects model responses containing more than ten suggestions", async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.OLLAMA_BASE_URL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      response: JSON.stringify({ testCases: Array.from({ length: 11 }, (_, index) => ({ title: `Case ${index + 1}` })) })
    })
  });
  try {
    await assert.rejects(
      generateTestSuggestions({ module: "order", requirement: "Check stock" }),
      (error) => error.statusCode === 502 && /expected test-case format/i.test(error.message)
    );
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});

test("rejects valid JSON that is not an object with a testCases array", async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.OLLAMA_BASE_URL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  try {
    for (const responseBody of ["null", "[]", "42", JSON.stringify({ other: [] })]) {
      global.fetch = async () => ({
        ok: true,
        json: async () => ({ response: responseBody })
      });
      await assert.rejects(
        generateTestSuggestions({ module: "product", requirement: "Validate product details" }),
        (error) => error.statusCode === 502 && /expected test-case format/i.test(error.message)
      );
    }
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});
