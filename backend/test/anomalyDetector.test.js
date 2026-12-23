const test = require("node:test");
const assert = require("node:assert/strict");
require("./helpers/harness");
const { detectAnomalies } = require("../services/anomalyDetector");

const steady = (count, ms = 200) => Array.from({ length: count }, (_, index) => ({ status: "UP", response_time: ms + (index % 5) * 4 }));
const failed = (count) => Array.from({ length: count }, () => ({ status: "DOWN", response_time: 10000 }));
const types = (checks, options) => detectAnomalies(checks, options).map((anomaly) => anomaly.type);

test("steady traffic, small jitter and short histories raise nothing", () => {
  assert.deepEqual(types([]), []);
  assert.deepEqual(types(steady(100)), []);
  assert.deepEqual(types([{ status: "UP", response_time: 60 }, ...steady(60, 20)]), []);
  assert.deepEqual(types([{ status: "UP", response_time: 5000 }, ...steady(10)]), []);
});

test("one slow response is a spike, not a shift", () => {
  assert.deepEqual(types([{ status: "UP", response_time: 2500 }, ...steady(80)]), ["LATENCY_SPIKE"]);
});

test("a sustained slowdown is a shift", () => {
  assert.ok(types([...steady(10, 700), ...steady(80)]).includes("LATENCY_SHIFT"));
});

test("a user limit needs three slow checks in a row", () => {
  const options = { latencyThresholdMs: 300 };
  assert.deepEqual(types(steady(2, 350).concat(steady(10)), options), []);
  assert.deepEqual(types(steady(3, 350).concat(steady(10)), options), ["LATENCY_THRESHOLD"]);
});

test("a rising failure rate is reported and timeouts do not distort latency", () => {
  assert.deepEqual(types([...failed(6), ...steady(60)]), ["ERROR_RATE"]);
  assert.deepEqual(types(failed(100)), []);
});
