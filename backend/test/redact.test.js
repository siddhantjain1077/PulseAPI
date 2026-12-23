const test = require("node:test");
const assert = require("node:assert/strict");
const { redactText, redactUrl, restoreRedactedUrl, REDACTED } = require("../utils/redact");

test("credentials are removed from free text and ordinary text is untouched", () => {
  const secrets = [
    "Authorization: Bearer abcdef123456", "api_key=supersecretvalue", "password: hunter2hunter2",
    "https://bob:pa55word@example.com/x", `sk-ant-${"x9".repeat(15)}`,
    "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.c2lnbmF0dXJl", `pulse_${"a1".repeat(24)}`, '{"token":"abc123def"}',
  ];
  for (const secret of secrets) {
    const clean = redactText(secret);
    assert.ok(clean.includes(REDACTED), secret);
    assert.doesNotMatch(clean, /abcdef123456|supersecret|hunter2|pa55word|x9x9x9|c2lnbmF0|a1a1a1|abc123def/, secret);
  }
  const plain = "pulseapi-backend-9aw7.onrender.com returned HTTP 503. Check the authentication method.";
  assert.equal(redactText(plain), plain);
});

test("a redacted URL is restored on the same host only", () => {
  const stored = "https://api.example.com/v1?api_key=real&page=1";
  const shown = redactUrl(stored);
  assert.ok(!shown.includes("real"));
  assert.equal(restoreRedactedUrl(shown.replace("page=1", "page=2"), stored), "https://api.example.com/v1?api_key=real&page=2");
  assert.ok(!restoreRedactedUrl(shown.replace("api.example.com", "evil.example"), stored).includes("real"));
});
