/**
 * backup-supabase.js
 * Exporta tabelas críticas dos projetos Supabase para:
 * 1. Arquivos JSON locais (backup/YYYY-MM-DD/supabase/)
 * 2. Tabela data_backups no Supabase Core
 *
 * Uso: node scripts/backup-supabase.js
 */

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const PROJECTS = [
  {
    name: 'oraculoai',
    url: 'https://uktaphunnucamktzkgbt.supabase.co',
    serviceKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVrdGFwaHVubnVjYW1rdHprZ2J0Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3OTA4OTUzNCwiZXhwIjoyMDk0NjY1NTM0fQ.89w4B8clQpcGb-szsuy2kkWuY44Sbowp5Pt-9nKtliE',
    tables: ['profiles', 'content_pieces', 'payments'],
  },
  {
    name: 'terapeutai',
    url: 'https://mmvkevztmnfxhkpwlnim.supabase.co',
    serviceKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1tdmtldnp0bW5meGhrcHdsbmltIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3Nzg0MzQ0MiwiZXhwIjoyMDkzNDE5NDQyfQ.GFE-fss5t2tnK0ZgXMYXONC22sr220wk6FLD8WnLJ78',
    tables: ['profiles', 'patients', 'sessions', 'payments'],
  },
  {
    name: 'zrogest',
    url: 'https://blasmhnlxmsubguchwwd.supabase.co',
    serviceKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJsYXNtaG5seG1zdWJndWNod3dkIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3ODY4OTg3NywiZXhwIjoyMDk0MjY1ODc3fQ.TfEtqbVWDnEyxeNrpUKojuE3PLb3ALhJmEyCcGtaLu0',
    tables: ['profiles', 'projects', 'tasks', 'team_members'],
  },
];

const core = createClient(
  process.env.SUPABASE_CORE_URL,
  process.env.SUPABASE_CORE_SERVICE_KEY
);

async function backupTable(client, projectName, tableName) {
  const { data, error } = await client.from(tableName).select('*');
  if (error) throw new Error(`${tableName}: ${error.message}`);
  return data || [];
}

async function saveLocal(date, projectName, tableName, items) {
  const dir = path.join(__dirname, '..', 'backup', date, 'supabase', projectName);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${tableName}.json`),
    JSON.stringify(items, null, 2)
  );
}

async function saveToCore(projectName, tableName, items) {
  const { error } = await core.from('data_backups').insert({
    project_id: projectName,
    table_name: tableName,
    record_count: items.length,
    data: items,
    source: 'supabase',
  });
  if (error) throw new Error(`Core insert (${tableName}): ${error.message}`);
}

async function main() {
  const date = new Date().toISOString().slice(0, 10);
  console.log(`\n🔒 Akasha Core — Backup Supabase (${date})\n`);

  const summary = [];

  for (const project of PROJECTS) {
    console.log(`\n📦 ${project.name} (${project.tables.length} tabelas)`);
    const client = createClient(project.url, project.serviceKey);

    for (const table of project.tables) {
      process.stdout.write(`   ${table}... `);
      try {
        const items = await backupTable(client, project.name, table);
        await saveLocal(date, project.name, table, items);
        await saveToCore(project.name, table, items);
        process.stdout.write(`✅ ${items.length} registros\n`);
        summary.push({ project: project.name, table, count: items.length, ok: true });
      } catch (err) {
        process.stdout.write(`❌ ${err.message}\n`);
        summary.push({ project: project.name, table, count: 0, ok: false, error: err.message });
      }
    }
  }

  const total = summary.filter(r => r.ok).reduce((a, r) => a + r.count, 0);
  const failed = summary.filter(r => !r.ok);

  console.log(`\n📊 Resumo: ${summary.filter(r => r.ok).length}/${summary.length} tabelas | ${total} registros`);

  await core.from('events').insert({
    project_id: 'akasha-core',
    type: 'backup',
    description: `Backup Supabase ${date}`,
    data: { tables: summary, total_records: total, failed_count: failed.length },
  });

  if (failed.length) {
    console.log(`\n⚠️  Falhas:`);
    failed.forEach(f => console.log(`   - ${f.project}/${f.table}: ${f.error}`));
    process.exit(1);
  }

  console.log(`\n✅ Backup salvo em: backup/${date}/supabase/\n`);
}

main().catch(err => { console.error('\n❌ Erro fatal:', err.message); process.exit(1); });
