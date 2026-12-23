/**
 * The only file that knows which AI vendor is in use. To add another, implement
 *   { name, model, complete({ system, messages, schema, effort, maxTokens, timeoutMs }) }
 * resolving to { data, usage: { inputTokens, outputTokens }, model }, or throwing AiProviderError.
 */
const { Anthropic } = require("@anthropic-ai/sdk");

const DEFAULT_MODEL = "claude-opus-5-6";
// Models that accept the server-side fallback for safety refusals.
const FALLBACK_MODELS = /^claude-(opus-5(-5|-6)?|sonnet-5-(5|6)|fable-5-(1|2))$/;

class AiProviderError extends Error {
  /** @param code TIMEOUT | RATE_LIMITED | AUTHENTICATION | REFUSED | INVALID_OUTPUT | UNAVAILABLE */
  constructor(code, message, usage) {
    super(message);
    this.code = code;
    this.usage = usage;
  }
}

const createAnthropicProvider = ({ apiKey, model = DEFAULT_MODEL, baseURL }) => {
  const client = new Anthropic({ apiKey, maxRetries: 1, ...(baseURL ? { baseURL } : {}) });

  const complete = async ({ system, messages, schema, effort = "medium", maxTokens = 8000, timeoutMs = 60000 }) => {
    let response;
    try {
      response = await client.beta.messages.create(
        {
          model,
          max_tokens: maxTokens,
          system,
          messages,
          output_config: { effort, format: { type: "json_schema", schema } },
          ...(FALLBACK_MODELS.test(model)
            ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
            : {}),
        },
        { timeout: timeoutMs }
      );
    } catch (error) {
      if (error instanceof Anthropic.APIConnectionTimeoutError) throw new AiProviderError("TIMEOUT", "The AI provider timed out.");
      if (error instanceof Anthropic.RateLimitError) throw new AiProviderError("RATE_LIMITED", "The AI provider is rate limiting requests.");
      if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
        throw new AiProviderError("AUTHENTICATION", "The AI provider rejected the configured API key.");
      }
      if (error instanceof Anthropic.APIError) throw new AiProviderError("UNAVAILABLE", `The AI provider returned an error (${error.status ?? "connection"}).`);
      throw error;
    }

    const usage = {
      inputTokens:
        (response.usage?.input_tokens || 0) +
        (response.usage?.cache_creation_input_tokens || 0) +
        (response.usage?.cache_read_input_tokens || 0),
      outputTokens: response.usage?.output_tokens || 0,
    };
    if (response.stop_reason === "refusal") throw new AiProviderError("REFUSED", "The AI provider declined this request.", usage);
    if (response.stop_reason !== "end_turn") {
      throw new AiProviderError("INVALID_OUTPUT", `The AI response was incomplete (${response.stop_reason}).`, usage);
    }
    const text = response.content.filter((block) => block.type === "text").map((block) => block.text).join("");
    try {
      return { data: JSON.parse(text), usage, model: response.model || model };
    } catch {
      throw new AiProviderError("INVALID_OUTPUT", "The AI response was not valid JSON.", usage);
    }
  };

  return { name: "anthropic", model, complete };
};

let cached;
let override;

/** Returns the configured provider, or null when AI is switched off or has no key. */
const getProvider = () => {
  if (override !== undefined) return override;
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey || process.env.AI_ENABLED === "false") return null;
  cached ??= createAnthropicProvider({ apiKey, model: process.env.AI_MODEL?.trim() || DEFAULT_MODEL });
  return cached;
};

/** Tests only. Pass undefined to go back to the environment. */
const setProviderForTests = (provider) => { override = provider; };

module.exports = { getProvider, createAnthropicProvider, setProviderForTests, AiProviderError, DEFAULT_MODEL };
