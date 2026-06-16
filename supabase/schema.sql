-- ============================================================
-- AKASHA CORE — Schema Central
-- Supabase project: akasha-core
-- Todos os projetos do ecossistema espelham dados críticos aqui.
-- ============================================================

-- ──────────────────────────────────────────────────────────────
-- EXTENSÕES
-- ──────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ──────────────────────────────────────────────────────────────
-- PROJETOS REGISTRADOS
-- Cada projeto do ecossistema se registra aqui.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,               -- 'astro-resumo', 'numerologia', etc
  name        TEXT NOT NULL,
  status      TEXT DEFAULT 'active',          -- active, paused, deprecated
  stack       JSONB DEFAULT '{}',             -- { "deploy": "vercel", "db": "dynamodb", "ai": "bedrock" }
  urls        JSONB DEFAULT '{}',             -- { "prod": "https://...", "vercel": "..." }
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ──────────────────────────────────────────────────────────────
-- BACKUPS DE DADOS CRÍTICOS
-- Cópia de segurança das tabelas de outros projetos.
-- Cada linha = 1 snapshot completo de 1 tabela de 1 projeto.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS data_backups (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id    TEXT NOT NULL REFERENCES projects(id),
  table_name    TEXT NOT NULL,                -- 'astro-users', 'astro-transacoes', etc
  record_count  INTEGER DEFAULT 0,
  data          JSONB NOT NULL,               -- array de registros exportados
  source        TEXT DEFAULT 'dynamodb',      -- 'dynamodb', 'supabase', 'manual'
  backed_up_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_data_backups_project ON data_backups(project_id, table_name, backed_up_at DESC);

-- ──────────────────────────────────────────────────────────────
-- CHAMADAS DE IA
-- Log de todas as chamadas feitas pelos projetos.
-- Permite: auditoria, custo, fallback tracking, debugging.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ai_calls (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id    TEXT REFERENCES projects(id),
  provider      TEXT NOT NULL,                -- 'bedrock', 'anthropic', 'groq', 'openai'
  model         TEXT NOT NULL,
  tier          TEXT DEFAULT 'default',       -- 'complex', 'simple', 'default'
  prompt_tokens INTEGER,
  output_tokens INTEGER,
  latency_ms    INTEGER,
  success       BOOLEAN DEFAULT true,
  error         TEXT,
  metadata      JSONB DEFAULT '{}',           -- { "feature": "blueprint-gen", "client": "..." }
  called_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_ai_calls_project ON ai_calls(project_id, called_at DESC);
CREATE INDEX idx_ai_calls_provider ON ai_calls(provider, called_at DESC);

-- ──────────────────────────────────────────────────────────────
-- CREDENCIAIS / SEGREDOS (referência — nunca os valores reais)
-- Mapeia onde cada credencial está configurada.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS credentials_map (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id  TEXT REFERENCES projects(id),
  key_name    TEXT NOT NULL,                  -- 'BEDROCK_ACCESS_KEY', 'MP_TOKEN', etc
  platform    TEXT NOT NULL,                  -- 'vercel', 'ecs', 'local', 'github'
  environment TEXT DEFAULT 'production',      -- 'production', 'preview', 'development'
  note        TEXT,                           -- ex: 'expira 2027-01', 'compartilhada com cosmos'
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ──────────────────────────────────────────────────────────────
-- LEADS CENTRALIZADOS
-- Todos os leads de todos os projetos em um lugar só.
-- Permite visão unificada do funil da empresa.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS leads (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id    TEXT REFERENCES projects(id),
  email         TEXT NOT NULL,
  name          TEXT,
  phone         TEXT,
  source        TEXT,                         -- 'mapa-gratis', 'instagram', 'organico', etc
  funnel_stage  TEXT DEFAULT 'lead',          -- 'lead', 'prospect', 'customer', 'churned'
  tags          TEXT[] DEFAULT '{}',
  data          JSONB DEFAULT '{}',           -- dados extras do projeto (data nasc, signo, etc)
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(email, project_id)
);

CREATE INDEX idx_leads_email ON leads(email);
CREATE INDEX idx_leads_project ON leads(project_id, created_at DESC);

-- ──────────────────────────────────────────────────────────────
-- EVENTOS / AUDITORIA
-- Log imutável de eventos importantes de qualquer projeto.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS events (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id  TEXT REFERENCES projects(id),
  type        TEXT NOT NULL,                  -- 'payment', 'user_signup', 'backup', 'deploy', 'error'
  description TEXT,
  data        JSONB DEFAULT '{}',
  occurred_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_events_project ON events(project_id, type, occurred_at DESC);

-- ──────────────────────────────────────────────────────────────
-- SEED: Projetos do ecossistema
-- ──────────────────────────────────────────────────────────────
INSERT INTO projects (id, name, status, stack, urls) VALUES
  ('astro-resumo',  'Astro Resumo (Akasha Cosmos)',  'active',
    '{"deploy":"ecs","db":"dynamodb","ai":"bedrock","infra":"aws"}',
    '{"prod":"https://astroresumo.com"}'),
  ('numerologia',   'Numerologia (Akasha Mapa)',      'active',
    '{"deploy":"vercel","db":"none","ai":"none","payments":"mercadopago"}',
    '{"prod":"https://numerologia-rosy.vercel.app"}'),
  ('oraculoai',     'OráculoAI (Akasha Cria)',        'active',
    '{"deploy":"vercel","db":"supabase","ai":"bedrock"}',
    '{"prod":"https://studioai-khaki.vercel.app"}'),
  ('terapeutai',    'TerapeutAI (Akasha Cuida)',      'active',
    '{"deploy":"vercel","db":"supabase","ai":"claude-api"}',
    '{"prod":""}'),
  ('rifa-digital',  'Rifa Digital (Akasha Vitrine)',  'active',
    '{"deploy":"vercel","db":"supabase","ai":"none","payments":"mercadopago"}',
    '{"prod":""}'),
  ('zrogest',       'ZroGest (Gestão Interna)',       'active',
    '{"deploy":"vercel","db":"supabase","ai":"none"}',
    '{"prod":"https://zrogest.vercel.app"}'),
  ('agencyos',      'AgencyOS + Code House',          'active',
    '{"deploy":"vercel+cli","db":"clickup","ai":"bedrock"}',
    '{"prod":"https://codehouse-web.vercel.app"}'),
  ('mapa-gratis',   'Mapa Grátis (Lead Magnet)',      'active',
    '{"deploy":"vercel","db":"google-sheets","ai":"none"}',
    '{"prod":"https://mapa-gratis.vercel.app"}'),
  ('mapa-vedico',   'Mapa Védico',                   'active',
    '{"deploy":"vercel","db":"supabase","ai":"bedrock"}',
    '{"prod":"https://astroresumo.com/mapavedico"}')
ON CONFLICT (id) DO NOTHING;
