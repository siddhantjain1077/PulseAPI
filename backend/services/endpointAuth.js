const crypto = require("crypto");
const dns = require("dns").promises;
const net = require("net");
const axios = require("axios");
const { SENSITIVE_NAME } = require("../utils/redact");

const AUTH_TYPES = new Set([
  "NONE",
  "API_KEY_HEADER",
  "API_KEY_QUERY",
  "BEARER",
  "BASIC",
  "CUSTOM_HEADERS",
]);
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);
const REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const HEADER_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const FORBIDDEN_HEADERS = new Set([
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

const authValidationError = (message) => {
  const error = new Error(message);
  error.code = "INVALID_AUTH_CONFIG";
  return error;
};

const targetValidationError = (message) => {
  const error = new Error(message);
  error.code = "INVALID_ENDPOINT_TARGET";
  return error;
};

const normalizeType = (type) => String(type || "NONE").trim().toUpperCase();

const validateHeader = (name, value) => {
  const headerName = String(name || "").trim();
  const headerValue = String(value ?? "");

  if (headerName.length > 100 || !HEADER_NAME_PATTERN.test(headerName) || FORBIDDEN_HEADERS.has(headerName.toLowerCase())) {
    throw authValidationError("Provide a valid, permitted HTTP header name.");
  }
  if (!headerValue || headerValue.length > 8192 || /[\r\n]/.test(headerValue)) {
    throw authValidationError("Provide a non-empty header value without line breaks.");
  }

  return { name: headerName, value: headerValue };
};

const validateAuthConfig = (input = {}) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw authValidationError("Authentication settings must be an object.");
  }

  const type = normalizeType(input.type);
  if (!AUTH_TYPES.has(type)) {
    throw authValidationError("Choose a supported authentication type.");
  }
  if (type === "NONE") return { type };

  if (type === "API_KEY_HEADER") {
    const headerName = String(input.headerName || "x-api-key").trim();
    const credential = validateHeader(headerName, input.value);
    return { type, headerName: credential.name, value: credential.value };
  }
  if (type === "API_KEY_QUERY") {
    const queryParamName = String(input.queryParamName || "").trim();
    if (!queryParamName || queryParamName.length > 100 || /[\s&#=?]/.test(queryParamName)) {
      throw authValidationError("Provide a valid query parameter name.");
    }
    const value = String(input.value ?? "");
    if (!value || value.length > 8192 || /[\r\n]/.test(value)) {
      throw authValidationError("Provide a non-empty API key without line breaks.");
    }
    return { type, queryParamName, value };
  }
  if (type === "BEARER") {
    const value = String(input.value ?? "");
    if (!value || value.length > 8192 || /[\r\n]/.test(value)) {
      throw authValidationError("Provide a non-empty bearer token without line breaks.");
    }
    return { type, value };
  }
  if (type === "BASIC") {
    const username = String(input.username ?? "");
    const password = String(input.password ?? "");
    if (!username || !password || username.includes(":") || username.length > 1024 || password.length > 8192 || /[\r\n]/.test(username + password)) {
      throw authValidationError("Provide a valid Basic Authentication username and password.");
    }
    return { type, username, password };
  }

  if (!Array.isArray(input.headers) || input.headers.length === 0 || input.headers.length > 30) {
    throw authValidationError("Add between 1 and 30 custom headers.");
  }
  const headers = input.headers.map((header) => validateHeader(header?.name, header?.value));
  const names = headers.map((header) => header.name.toLowerCase());
  if (new Set(names).size !== names.length) {
    throw authValidationError("Custom header names must be unique.");
  }
  if (headers.reduce((total, header) => total + header.name.length + header.value.length, 0) > 12000) {
    throw authValidationError("Custom headers exceed the total request header size limit.");
  }
  return { type, headers };
};

const mergeAuthConfig = (previous, nextInput) => {
  const type = normalizeType(nextInput?.type);
  if (previous?.type !== type || type === "NONE") return validateAuthConfig(nextInput);

  const merged = { ...previous, ...nextInput, type };
  if (type === "API_KEY_HEADER" || type === "API_KEY_QUERY" || type === "BEARER") {
    merged.value = nextInput.value || previous.value;
  } else if (type === "BASIC") {
    merged.username = nextInput.username || previous.username;
    merged.password = nextInput.password || previous.password;
  } else if (type === "CUSTOM_HEADERS") {
    const oldHeaders = new Map((previous.headers || []).map((header) => [header.name.toLowerCase(), header.value]));
    merged.headers = (nextInput.headers || []).map((header) => ({
      ...header,
      value: header.value || oldHeaders.get(String(header.name || "").toLowerCase()) || "",
    }));
  }

  return validateAuthConfig(merged);
};

const getEncryptionKey = () => {
  const value = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (!value) {
    throw new Error("CREDENTIAL_ENCRYPTION_KEY must be configured before saving or using endpoint credentials.");
  }

  const key = /^[0-9a-f]{64}$/i.test(value)
    ? Buffer.from(value, "hex")
    : Buffer.from(value, "base64");
  if (key.length !== 32) {
    throw new Error("CREDENTIAL_ENCRYPTION_KEY must encode exactly 32 bytes (base64 or 64 hexadecimal characters).");
  }
  return key;
};

const encryptAuthConfig = (config) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(config), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
};

const decryptAuthConfig = (value) => {
  if (!value) return { type: "NONE" };
  const [version, ivText, tagText, encryptedText] = value.split(":");
  if (version !== "v1" || !ivText || !tagText || !encryptedText) {
    throw new Error("Stored endpoint credentials use an unsupported encryption format.");
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(ivText, "base64")
  );
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedText, "base64")),
    decipher.final(),
  ]).toString("utf8");
  return validateAuthConfig(JSON.parse(decrypted));
};

const ipv4ToNumber = (address) => address.split(".").reduce(
  (number, octet) => ((number << 8) | Number(octet)) >>> 0,
  0
);

const inIpv4Range = (address, network, prefix) => {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipv4ToNumber(address) & mask) === (ipv4ToNumber(network) & mask);
};

const isPublicAddress = (address) => {
  const family = net.isIP(address);
  if (family === 4) {
    const blockedRanges = [
      ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
      ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
      ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
      ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
      ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
    ];
    return !blockedRanges.some(([network, prefix]) => inIpv4Range(address, network, prefix));
  }
  if (family !== 6) return false;

  const normalized = address.toLowerCase().split("%")[0];
  const [left, right = ""] = normalized.split("::");
  const leftParts = left.split(":").filter(Boolean);
  const rightParts = right.split(":").filter(Boolean);
  const ipv6Parts = [
    ...leftParts,
    ...Array(Math.max(0, 8 - leftParts.length - rightParts.length)).fill("0"),
    ...rightParts,
  ];
  const firstHextet = Number.parseInt(ipv6Parts[0] || "0", 16);
  if (firstHextet < 0x2000 || firstHextet > 0x3fff) return false;
  if (ipv6Parts[0] === "2001" && Number.parseInt(ipv6Parts[1] || "0", 16) <= 0x1ff) return false;
  if (normalized.startsWith("2002:") || normalized.startsWith("3fff:")) return false;
  return true;
};

const resolvePublicHost = async (hostname) => {
  const address = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(address)) {
    if (!isPublicAddress(address)) throw targetValidationError("The endpoint host must resolve to a public IP address.");
    return [{ address, family: net.isIP(address) }];
  }

  if (!hostname || hostname.toLowerCase() === "localhost" || hostname.toLowerCase().endsWith(".localhost") || hostname.toLowerCase().endsWith(".local")) {
    throw targetValidationError("The endpoint host must be a public internet address.");
  }

  let timeout;
  const records = await Promise.race([
    dns.lookup(hostname, { all: true, verbatim: true }),
    new Promise((resolve, reject) => {
      timeout = setTimeout(() => {
        const error = new Error("DNS lookup timed out.");
        error.code = "ETIMEDOUT";
        reject(error);
      }, 5000);
    }),
  ]).finally(() => clearTimeout(timeout));
  if (!records.length || records.some((record) => !isPublicAddress(record.address))) {
    throw targetValidationError("The endpoint host must resolve only to public IP addresses.");
  }
  return records;
};

const validateRequestHeaders = (input) => {
  if (input == null) return {};
  if (typeof input !== "object" || Array.isArray(input)) throw authValidationError("Request headers must be an object of names and values.");
  const entries = Object.entries(input);
  if (entries.length > 20) throw authValidationError("Add at most 20 request headers.");
  const headers = {};
  for (const [name, value] of entries) {
    const header = validateHeader(name, value);
    if (SENSITIVE_NAME.test(header.name)) {
      throw authValidationError(`Set "${header.name}" under Authentication, where it is encrypted.`);
    }
    headers[header.name] = header.value;
  }
  return headers;
};

const buildRequestConfig = (url, method, auth, resolvedAddresses, request = {}) => {
  const target = new URL(url);
  const normalizedAuth = validateAuthConfig(auth);
  const headers = { Accept: "*/*", ...request.headers };
  const normalizedMethod = String(method || "GET").toUpperCase();
  const sendsBody = Boolean(request.body) && ["POST", "PUT", "PATCH", "DELETE"].includes(normalizedMethod);
  if (sendsBody && !Object.keys(headers).some((name) => name.toLowerCase() === "content-type")) {
    headers["Content-Type"] = "application/json";
  }

  if (normalizedAuth.type === "API_KEY_HEADER") {
    headers[normalizedAuth.headerName] = normalizedAuth.value;
  } else if (normalizedAuth.type === "BEARER") {
    headers.Authorization = `Bearer ${normalizedAuth.value}`;
  } else if (normalizedAuth.type === "BASIC") {
    headers.Authorization = `Basic ${Buffer.from(`${normalizedAuth.username}:${normalizedAuth.password}`).toString("base64")}`;
  } else if (normalizedAuth.type === "CUSTOM_HEADERS") {
    for (const header of normalizedAuth.headers) headers[header.name] = header.value;
  } else if (normalizedAuth.type === "API_KEY_QUERY") {
    target.searchParams.set(normalizedAuth.queryParamName, normalizedAuth.value);
  }

  const hostname = target.hostname.replace(/^\[|\]$/g, "");
  const family = net.isIP(hostname);
  if (!resolvedAddresses.some((record) => !family || record.family === family)) {
    throw targetValidationError("The endpoint host could not be resolved safely.");
  }

  return {
    method: normalizedMethod,
    url: target.toString(),
    headers,
    ...(sendsBody ? { data: request.body } : {}),
    timeout: request.timeoutMs || REQUEST_TIMEOUT_MS,
    maxRedirects: 0,
    maxContentLength: MAX_RESPONSE_BYTES,
    maxBodyLength: MAX_RESPONSE_BYTES,
    validateStatus: () => true,
    lookup(host, options, callback) {
      if (typeof options === "function") {
        callback = options;
        options = {};
      }
      const compatibleAddresses = resolvedAddresses.filter((record) => !options?.family || record.family === options.family);
      if (!compatibleAddresses.length) {
        callback(targetValidationError("The endpoint host could not be resolved safely."));
      } else if (options?.all) {
        callback(null, compatibleAddresses.map(({ address: resolvedAddress, family: resolvedFamily }) => ({ address: resolvedAddress, family: resolvedFamily })));
      } else {
        callback(null, compatibleAddresses[0].address, compatibleAddresses[0].family);
      }
    },
  };
};

const validateTarget = async (url, method, auth) => {
  if (typeof url !== "string" || url.length > 500) throw targetValidationError("Provide a valid HTTP or HTTPS endpoint URL.");
  let target;
  try {
    target = new URL(url);
  } catch {
    throw targetValidationError("Provide a valid HTTP or HTTPS endpoint URL.");
  }
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) {
    throw targetValidationError("Endpoint URLs must use HTTP or HTTPS and must not contain embedded credentials.");
  }
  if (target.hash) throw targetValidationError("Endpoint URLs must not contain fragments.");
  const normalizedMethod = String(method || "GET").toUpperCase();
  if (!METHODS.has(normalizedMethod)) throw targetValidationError("Choose a supported HTTP method.");

  const normalizedAuth = validateAuthConfig(auth);
  if (normalizedAuth.type !== "NONE" && target.protocol !== "https:") {
    throw targetValidationError("HTTPS is required when sending authentication credentials.");
  }
  const addresses = await resolvePublicHost(target.hostname);
  return { target: target.toString(), method: normalizedMethod, auth: normalizedAuth, addresses };
};

const classifyResponse = (statusCode) => {
  if (statusCode >= 200 && statusCode < 300) {
    return { success: true, result: "success", message: `Authentication request succeeded with HTTP ${statusCode}.` };
  }
  if (statusCode === 401) {
    return { success: false, result: "unauthorized", message: "The API returned 401 Unauthorized. Check the credentials and authentication method." };
  }
  if (statusCode === 403) {
    return { success: false, result: "forbidden", message: "The API returned 403 Forbidden. The credentials may lack permission for this resource." };
  }
  if (statusCode >= 300 && statusCode < 400) {
    return { success: false, result: "redirect", message: `The API returned HTTP ${statusCode}; redirects are not followed to protect credentials.` };
  }
  return { success: false, result: "http_error", message: `The API responded with HTTP ${statusCode}. Only a 2xx response counts as a successful test.` };
};

const probeEndpoint = async ({ url, method, auth, headers, body, timeoutMs = REQUEST_TIMEOUT_MS }) => {
  let validated;
  try {
    validated = await validateTarget(url, method, auth);
  } catch (error) {
    if (error.code === "ETIMEDOUT") {
      return { success: false, result: "timeout", statusCode: null, message: "The API host lookup timed out." };
    }
    if (["ENOTFOUND", "EAI_AGAIN", "ENODATA", "EAI_FAIL"].includes(error.code)) {
      return { success: false, result: "network_error", statusCode: null, message: "The API host could not be resolved." };
    }
    throw error;
  }
  try {
    const response = await axios(buildRequestConfig(
      validated.target,
      validated.method,
      validated.auth,
      validated.addresses,
      { headers, body, timeoutMs }
    ));
    return { ...classifyResponse(response.status), statusCode: response.status };
  } catch (error) {
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      return { success: false, result: "timeout", statusCode: null, message: `The API request timed out after ${timeoutMs / 1000} seconds.` };
    }
    if (error.code === "ERR_FR_MAX_BODY_LENGTH_EXCEEDED" || error.code === "ERR_BAD_RESPONSE") {
      return { success: false, result: "response_error", statusCode: null, message: "The API response exceeded the monitoring limit." };
    }
    return { success: false, result: "network_error", statusCode: null, message: "The API could not be reached due to a network or TLS error." };
  }
};

const getPublicAuthMetadata = (config, testStatus, testedAt) => {
  const metadata = {
    auth_type: config.type,
    has_authentication: config.type !== "NONE",
    auth_test_status: testStatus || "NOT_TESTED",
    auth_tested_at: testedAt || null,
  };
  if (config.type === "API_KEY_HEADER") metadata.auth_config = { headerName: config.headerName };
  if (config.type === "API_KEY_QUERY") metadata.auth_config = { queryParamName: config.queryParamName };
  if (config.type === "CUSTOM_HEADERS") {
    metadata.auth_config = { headers: config.headers.map(({ name }) => ({ name })) };
  }
  return metadata;
};

module.exports = {
  validateAuthConfig,
  validateRequestHeaders,
  mergeAuthConfig,
  encryptAuthConfig,
  decryptAuthConfig,
  validateTarget,
  buildRequestConfig,
  classifyResponse,
  probeEndpoint,
  getPublicAuthMetadata,
};
