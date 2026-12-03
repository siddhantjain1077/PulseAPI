const test = require("node:test");
const assert = require("node:assert/strict");

process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

const {
  validateAuthConfig,
  mergeAuthConfig,
  encryptAuthConfig,
  decryptAuthConfig,
  buildRequestConfig,
  classifyResponse,
  validateTarget,
} = require("../services/endpointAuth");

const address = [{ address: "203.0.113.10", family: 4 }];

test("API keys are applied to the configured header or query parameter", () => {
  const header = buildRequestConfig(
    "https://api.example.test/health",
    "GET",
    { type: "API_KEY_HEADER", headerName: "x-api-key", value: "private-value" },
    address
  );
  assert.equal(header.headers["x-api-key"], "private-value");
  assert.equal(header.maxRedirects, 0);

  const query = buildRequestConfig(
    "https://api.example.test/health?region=west",
    "GET",
    { type: "API_KEY_QUERY", queryParamName: "token", value: "private-value" },
    address
  );
  assert.equal(new URL(query.url).searchParams.get("token"), "private-value");
  assert.equal(new URL(query.url).searchParams.get("region"), "west");
});

test("Bearer, Basic, and custom header authentication produce the correct request headers", () => {
  const bearer = buildRequestConfig(
    "https://api.example.test",
    "GET",
    { type: "BEARER", value: "private-token" },
    address
  );
  assert.equal(bearer.headers.Authorization, "Bearer private-token");

  const basic = buildRequestConfig(
    "https://api.example.test",
    "GET",
    { type: "BASIC", username: "user", password: "pass" },
    address
  );
  assert.equal(basic.headers.Authorization, `Basic ${Buffer.from("user:pass").toString("base64")}`);

  const custom = buildRequestConfig(
    "https://api.example.test",
    "GET",
    { type: "CUSTOM_HEADERS", headers: [{ name: "x-tenant", value: "tenant-1" }] },
    address
  );
  assert.equal(custom.headers["x-tenant"], "tenant-1");
});

test("credentials are encrypted at rest and authenticated encryption rejects tampering", () => {
  const config = validateAuthConfig({
    type: "BASIC",
    username: "private-user",
    password: "private-password",
  });
  const encrypted = encryptAuthConfig(config);
  assert.equal(encrypted.includes("private-password"), false);
  assert.deepEqual(decryptAuthConfig(encrypted), config);
  assert.throws(() => decryptAuthConfig(`${encrypted.slice(0, -2)}aa`));
});

test("editing unchanged credentials preserves omitted secrets but rejects unsafe values", () => {
  const previous = validateAuthConfig({
    type: "BASIC",
    username: "saved-user",
    password: "saved-password",
  });
  assert.deepEqual(
    mergeAuthConfig(previous, { type: "BASIC", username: "", password: "" }),
    previous
  );
  assert.throws(
    () => validateAuthConfig({ type: "API_KEY_HEADER", headerName: "x-test", value: "bad\r\nvalue" }),
    /line breaks/
  );
});

test("authentication outcomes distinguish 2xx, unauthorized, forbidden, and redirects", () => {
  assert.equal(classifyResponse(204).success, true);
  assert.equal(classifyResponse(401).result, "unauthorized");
  assert.equal(classifyResponse(403).result, "forbidden");
  assert.equal(classifyResponse(302).result, "redirect");
});

test("monitoring rejects local targets and credential-bearing HTTP requests", async () => {
  await assert.rejects(
    validateTarget("http://127.0.0.1/health", "GET", { type: "NONE" }),
    /public IP address/
  );
  await assert.rejects(
    validateTarget("http://api.example.test/health", "GET", { type: "BEARER", value: "token" }),
    /HTTPS is required/
  );
  await assert.rejects(
    validateTarget("https://[2::1]/health", "GET", { type: "NONE" }),
    /public IP address/
  );
});
