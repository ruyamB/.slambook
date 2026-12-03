import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, query } from './index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigrations() {
  console.log('🚀 Connecting to Neon PostgreSQL...');
  try {
    // 1. Verify connection
    const testResult = await query('SELECT NOW() as current_time, current_database() as db_name, version()');
    console.log(`✅ Connected successfully to database: "${testResult.rows[0].db_name}"`);
    console.log(`🕒 Server Time: ${testResult.rows[0].current_time}`);

    // 2. Read and apply schema.sql
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');

    console.log('📜 Executing schema migrations...');
    await query(schemaSql);
    console.log('✅ Schema migration executed successfully!');

    // 3. Verify created tables
    const tablesResult = await query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);

    console.log('\n📊 Tables in public schema:');
    tablesResult.rows.forEach((row, i) => {
      console.log(`  ${i + 1}. ${row.table_name}`);
    });

    // 4. Check columns of each table
    for (const row of tablesResult.rows) {
      const colResult = await query(`
        SELECT column_name, data_type, is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1
        ORDER BY ordinal_position;
      `, [row.table_name]);
      
      console.log(`\n🔍 Structure of "${row.table_name}":`);
      colResult.rows.forEach((col) => {
        console.log(`   - ${col.column_name}: ${col.data_type} (nullable: ${col.is_nullable})`);
      });
    }

    console.log('\n✨ Database migration completed and verified with 0 errors!');
  } catch (error: any) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigrations();
