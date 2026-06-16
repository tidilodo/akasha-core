/**
 * lib/ai.js — Akasha Core AI Provider
 *
 * Camada única de abstração de IA para todos os projetos do ecossistema.
 * Troca de provider = mudar 1 env var. Zero mudança no código de negócio.
 *
 * Uso:
 *   const { ai } = require('@akasha/core') // ou require('./lib/ai')
 *   const result = await ai.generate({ prompt: '...', tier: 'complex' })
 *
 * Providers suportados: bedrock | anthropic | groq
 * Tiers: complex (raciocínio pesado) | simple (tarefas rápidas) | default
 */

require('dotenv').config();

// ── Providers ────────────────────────────────────────────────────────────────

async function callBedrock({ system, prompt, maxTokens }) {
  const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');
  const client = new BedrockRuntimeClient({
    region: process.env.AWS_REGION || 'us-east-2',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });
  const body = JSON.stringify({
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: maxTokens || 4096,
    ...(system ? { system } : {}),
    messages: [{ role: 'user', content: prompt }],
  });
  const res = await client.send(new InvokeModelCommand({
    modelId: process.env.BEDROCK_MODEL_ID || 'us.anthropic.claude-sonnet-4-6',
    body,
    contentType: 'application/json',
  }));
  const payload = JSON.parse(new TextDecoder().decode(res.body));
  return payload.content[0].text;
}

async function callAnthropic({ system, prompt, maxTokens }) {
  const Anthropic = require('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6',
    max_tokens: maxTokens || 4096,
    ...(system ? { system } : {}),
    messages: [{ role: 'user', content: prompt }],
  });
  return res.content[0].text;
}

async function callGroq({ system, prompt, maxTokens }) {
  const axios = require('axios');
  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  messages.push({ role: 'user', content: prompt });
  const res = await axios.post(
    'https://api.groq.com/openai/v1/chat/completions',
    { model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', max_tokens: maxTokens || 4096, messages },
    { headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' } }
  );
  return res.data.choices[0].message.content;
}

const PROVIDERS = { bedrock: callBedrock, anthropic: callAnthropic, groq: callGroq };

// ── Roteamento por tier ───────────────────────────────────────────────────────
// Muda o provider sem tocar no código de negócio — só env vars.
const TIER = {
  complex: process.env.AI_PROVIDER_COMPLEX || 'bedrock',
  simple:  process.env.AI_PROVIDER_SIMPLE  || process.env.AI_PROVIDER_COMPLEX || 'bedrock',
  default: process.env.AI_PROVIDER_DEFAULT || process.env.AI_PROVIDER_COMPLEX || 'bedrock',
};

// ── Função principal ──────────────────────────────────────────────────────────

/**
 * @param {object} opts
 * @param {string} opts.prompt
 * @param {string} [opts.system]
 * @param {'complex'|'simple'|'default'} [opts.tier]
 * @param {number} [opts.maxTokens]
 * @param {boolean} [opts.json]  — se true, faz parse do retorno como JSON
 * @returns {Promise<string|object>}
 */
async function generate({ prompt, system, tier = 'default', maxTokens, json = false }) {
  const providerName = TIER[tier] || TIER.default;
  const provider = PROVIDERS[providerName];
  if (!provider) throw new Error(`AI provider desconhecido: "${providerName}". Válidos: ${Object.keys(PROVIDERS).join(', ')}`);

  const raw = await provider({ system, prompt, maxTokens });

  if (!json) return raw;

  const cleaned = raw.replace(/```json\s*/g, '').replace(/```\s*$/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Falha ao parsear JSON (provider: ${providerName}):\n${raw.slice(0, 300)}`);
  }
}

// ── Fallback automático ───────────────────────────────────────────────────────
// Se o provider principal falhar, tenta o próximo na lista.

async function generateWithFallback(opts, fallbackOrder) {
  const order = fallbackOrder || [TIER[opts.tier || 'default'], 'anthropic', 'bedrock', 'groq']
    .filter((v, i, a) => a.indexOf(v) === i); // dedup mantendo ordem

  let lastErr;
  for (const providerName of order) {
    const provider = PROVIDERS[providerName];
    if (!provider) continue;
    try {
      const raw = await provider(opts);
      if (!opts.json) return raw;
      const cleaned = raw.replace(/```json\s*/g, '').replace(/```\s*$/g, '').trim();
      return JSON.parse(cleaned);
    } catch (err) {
      console.warn(`⚠️  AI provider "${providerName}" falhou: ${err.message}. Tentando próximo...`);
      lastErr = err;
    }
  }
  throw new Error(`Todos os providers falharam. Último erro: ${lastErr?.message}`);
}

module.exports = { generate, generateWithFallback, PROVIDERS, TIER };
