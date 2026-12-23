import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App";
import API from "../services/api";

const endpoint = {
  id: 7, name: "Payments API", url: "https://pay.example.com/health", method: "GET", category: "Core", status: "DOWN", response_time: 120,
  uptime_percentage: "97.5", last_checked_at: "2026-01-01T00:00:00Z", created_at: "2026-01-01T00:00:00Z", auth_type: "BEARER", has_authentication: true,
  auth_config: {}, monitoring_enabled: true, check_interval_seconds: 300, timeout_ms: 10000, latency_threshold_ms: null, request_headers: {}, request_body: null,
};
const incident = {
  id: 3, endpoint_id: 7, endpoint_name: "Payments API", title: "Payments API is down", status: "ONGOING", severity: "HIGH", error_message: "HTTP 503",
  status_code: 503, failure_type: "HTTP", failed_checks: 4, started_at: "2026-01-01T00:00:00Z", method: "GET", endpoint_url: endpoint.url,
};
let routes;
let sent;

beforeEach(() => {
  sent = [];
  routes = {
    "get /endpoints": [endpoint],
    "get /endpoints/7": endpoint,
    "get /endpoints/incidents": [incident],
    "get /incidents/3": { incident, timeline: [{ type: "OPENED", message: "HTTP 503", at: incident.started_at }], checks: [], similar: [], analysis: null },
    "get /ai/status": { available: false, model: null, usedToday: 0, dailyLimit: 50, last30Days: {} },
    "get /account/notifications": { notifications: [], unread: 0 },
    "get /account/keys": [],
    "get /analytics/overview": { totals: { endpoints: 0 }, endpoints: [], problems: [] },
  };
  // Answer at the adapter so the real interceptors still run.
  API.defaults.adapter = async (config) => {
    const key = `${config.method} ${config.url.split("?")[0]}`;
    sent.push({ key, url: config.url, body: config.data && JSON.parse(config.data) });
    const answer = routes[key];
    const status = answer?.httpStatus || (answer === undefined ? 404 : 200);
    const response = { status, data: answer?.httpStatus ? answer.data : answer ?? { message: "Not found" }, headers: {}, config };
    if (status < 400) return response;
    throw Object.assign(new Error("Request failed"), { config, response, request: {} });
  };
  localStorage.setItem("token", "test-token");
  localStorage.setItem("user", JSON.stringify({ id: 1, name: "Test Person", email: "person@example.test" }));
});

const open = (path) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

describe("signing in", () => {
  it("sends signed-out visitors to the sign-in page", async () => {
    localStorage.clear();
    open("/reports");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
  });

  it("shows the server's reason when a password is wrong and keeps the form", async () => {
    localStorage.clear();
    routes["post /auth/login"] = { httpStatus: 401, data: { message: "Invalid email or password" } };
    open("/login");
    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "person@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Invalid email or password");
    expect(screen.getByLabelText("Email").value).toBe("person@example.test");
  });
});

describe("overview", () => {
  it("offers a first step instead of empty figures", async () => {
    open("/dashboard");
    expect(await screen.findByText("Add your first endpoint")).toBeTruthy();
  });

  it("reports a failed load without inventing figures", async () => {
    routes["get /analytics/overview"] = { httpStatus: 500, data: { message: "Analytics are unavailable." } };
    open("/dashboard");
    expect((await screen.findByRole("alert")).textContent).toContain("Analytics are unavailable.");
    expect(screen.queryByText("Uptime")).toBeNull();
  });
});

describe("endpoints", () => {
  it("deletes only after confirmation", async () => {
    routes["delete /endpoints/7"] = {};
    open("/endpoints");
    fireEvent.click(await screen.findByRole("button", { name: "Delete Payments API" }));
    const dialog = screen.getByRole("dialog");
    expect(sent.some(({ key }) => key.startsWith("delete"))).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete endpoint" }));
    expect(await screen.findByText("No endpoints yet")).toBeTruthy();
  });

  it("pauses monitoring without resending the endpoint's credentials", async () => {
    routes["put /endpoints/7"] = { ...endpoint, monitoring_enabled: false };
    open("/endpoints");
    fireEvent.click(await screen.findByRole("button", { name: "Pause Payments API" }));
    expect(await screen.findByRole("button", { name: "Resume Payments API" })).toBeTruthy();
    expect(sent.find(({ key }) => key === "put /endpoints/7").body).toEqual({ monitoring_enabled: false });
  });

  it("saves settings as the types the API expects", async () => {
    routes["put /endpoints/7"] = endpoint;
    open("/endpoint/7/edit");
    fireEvent.change(await screen.findByLabelText("Check interval"), { target: { value: "900" } });
    fireEvent.change(screen.getByLabelText("Slow response limit (ms)"), { target: { value: "800" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(sent.some(({ key }) => key === "put /endpoints/7")).toBe(true));
    expect(sent.find(({ key }) => key === "put /endpoints/7").body).toMatchObject({ check_interval_seconds: 900, latency_threshold_ms: 800, timeout_ms: 10000, request_body: null });
  });

  it("warns that write methods send real requests", async () => {
    open("/add-endpoint");
    const method = await screen.findByLabelText("Method");
    expect(screen.queryByText(/sends a real/)).toBeNull();
    fireEvent.change(method, { target: { value: "POST" } });
    expect(screen.getByText(/sends a real POST request/)).toBeTruthy();
  });
});

describe("AI", () => {
  it("says AI is not set up and leaves the incident usable", async () => {
    open("/incidents/3");
    expect(await screen.findByText(/AI analysis is not set up/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Analyze incident" })).toBeNull();
    expect(screen.getByRole("button", { name: "Acknowledge" })).toBeTruthy();
  });

  it("shows an analysis with linked evidence and renders model text as text", async () => {
    routes["get /ai/status"] = { available: true, model: "test-model", usedToday: 1, dailyLimit: 50, last30Days: {} };
    routes["post /ai/incidents/3/analyze"] = {
      id: 1, model: "test-model", created_at: "2026-01-01T00:00:00Z",
      result: {
        summary: "<img src=x onerror=alert(1)>", probable_cause: "Upstream overload", confidence: "MEDIUM", evidence: [{ text: "Four checks failed", refs: ["log:12"] }],
        alternative_causes: [], debugging_steps: ["Check the gateway"], next_investigation: "Gateway logs", resolution_summary: "", missing_information: [],
      },
    };
    open("/incidents/3");
    fireEvent.click(await screen.findByRole("button", { name: "Analyze incident" }));
    expect(await screen.findByText("Possible cause, medium confidence")).toBeTruthy();
    expect(screen.getByRole("link", { name: "log 12" }).getAttribute("href")).toBe("/logs?log=12");
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });

  it("explains a provider failure and lets the user try again", async () => {
    routes["get /ai/status"] = { available: true, model: "test-model", usedToday: 1, dailyLimit: 50, last30Days: {} };
    routes["post /ai/incidents/3/analyze"] = { httpStatus: 503, data: { message: "The AI provider is busy.", code: "AI_UNAVAILABLE" } };
    open("/incidents/3");
    fireEvent.click(await screen.findByRole("button", { name: "Analyze incident" }));
    expect((await screen.findByRole("alert")).textContent).toContain("The AI provider is busy.");
    expect(screen.getByRole("button", { name: "Analyze incident" }).disabled).toBe(false);
  });
});

describe("access keys", () => {
  it("shows a new key once", async () => {
    const key = "pulse_test_only_value";
    routes["post /account/keys"] = { id: 1, name: "Script", key_prefix: "pulse_test_o", key };
    open("/api-keys");
    fireEvent.click(await screen.findByRole("button", { name: "Create key" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Script" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create key" }));
    expect((await screen.findByRole("textbox", { name: "New access key" })).value).toBe(key);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByDisplayValue(key)).toBeNull();
    expect(JSON.stringify(localStorage)).not.toContain(key);
  });
});

describe("shell", () => {
  it("opens search from the keyboard and goes to the chosen endpoint", async () => {
    open("/settings");
    await screen.findByRole("navigation", { name: "Main" });
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = screen.getByRole("combobox", { name: "Search" });
    fireEvent.change(input, { target: { value: "payments" } });
    await screen.findByRole("option", { name: /Payments API.*Endpoint/ });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByRole("heading", { level: 1, name: "Payments API" })).toBeTruthy();
  });

  it("remembers the chosen theme", async () => {
    open("/settings");
    fireEvent.click(await screen.findByRole("button", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("pulseapi-theme")).toBe("light");
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
