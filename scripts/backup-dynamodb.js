/**
 * backup-dynamodb.js
 * Exporta todas as tabelas DynamoDB do Astro Resumo para:
 * 1. Arquivos JSON locais (backup/YYYY-MM-DD/)
 * 2. Tabela data_backups no Supabase Central
 *
 * Uso: node scripts/backup-dynamodb.js
 * Cron: rodar diariamente (ex: via GitHub Actions ou manualmente)
 */

require('dotenv').config();
const { DynamoDBClient, ScanCommand } = require('@aws-sdk/client-dynamodb');
const { unmarshall } = require('@aws-sdk/util-dynamodb');
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const TABLES = [
  'astro-users',
  'astro-reset-tokens',
  'astro-transacoes',
  'astro-agendamentos',
  'astro-resumos',
  'astro-eventos',
  'astro-afiliados',
  'astro-blog',
  'astro-glossario',
  'astro-parceiros',
  'astro-assinaturas-parceiros',
  'astro-parceiro-servicos',
  'astro-parceiros-candidaturas',
  'astro-videos-exclusivos',
  'human-design-pedidos',
  'human-design-dados-nascimento',
  'human-design-bodygraph-cache',
];

const dynamo = new DynamoDBClient({
  region: 'us-east-2', // tabelas do Astro Resumo sempre em us-east-2
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const supabase = createClient(
  process.env.SUPABASE_CORE_URL,
  process.env.SUPABASE_CORE_SERVICE_KEY
);

async function scanTable(tableName) {
  const items = [];
  let lastKey = undefined;

  do {
    const cmd = new ScanCommand({
      TableName: tableName,
      ...(lastKey ? { ExclusiveStartKey: lastKey } : {}),
    });
    const res = await dynamo.send(cmd);
    items.push(...(res.Items || []).map(unmarshall));
    lastKey = res.LastEvaluatedKey;
  } while (lastKey);

  return items;
}

async function saveLocal(date, tableName, items) {
  const dir = path.join(__dirname, '..', 'backup', date);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${tableName}.json`);
  fs.writeFileSync(file, JSON.stringify(items, null, 2));
  return file;
}

async function saveSupabase(tableName, items) {
  const { error } = await supabase.from('data_backups').insert({
    project_id: 'astro-resumo',
    table_name: tableName,
    record_count: items.length,
    data: items,
    source: 'dynamodb',
  });
  if (error) throw new Error(`Supabase insert error (${tableName}): ${error.message}`);
}

async function logEvent(type, description, data) {
  await supabase.from('events').insert({
    project_id: 'astro-resumo',
    type,
    description,
    data,
  });
}

async function main() {
  const date = new Date().toISOString().slice(0, 10);
  console.log(`\n🔒 Akasha Core — Backup DynamoDB (${date})\n`);

  const results = [];

  for (const table of TABLES) {
    process.stdout.write(`  📦 ${table}... `);
    try {
      const items = await scanTable(table);
      await saveLocal(date, table, items);

      if (process.env.SUPABASE_CORE_URL) {
        await saveSupabase(table, items);
        process.stdout.write(`✅ ${items.length} registros (local + Supabase)\n`);
      } else {
        process.stdout.write(`✅ ${items.length} registros (local)\n`);
      }

      results.push({ table, count: items.length, ok: true });
    } catch (err) {
      process.stdout.write(`❌ ${err.message}\n`);
      results.push({ table, count: 0, ok: false, error: err.message });
    }
  }

  const total = results.filter(r => r.ok).reduce((a, r) => a + r.count, 0);
  const failed = results.filter(r => !r.ok);

  console.log(`\n📊 Resumo: ${results.filter(r => r.ok).length}/${TABLES.length} tabelas | ${total} registros`);

  if (process.env.SUPABASE_CORE_URL) {
    await logEvent('backup', `Backup DynamoDB ${date}`, {
      tables: results,
      total_records: total,
      failed_count: failed.length,
    });
  }

  if (failed.length) {
    console.log(`\n⚠️  Falhas:`);
    failed.forEach(f => console.log(`   - ${f.table}: ${f.error}`));
    process.exit(1);
  }

  console.log(`\n✅ Backup salvo em: backup/${date}/\n`);
}

main().catch(err => { console.error('\n❌ Erro fatal:', err.message); process.exit(1); });
