// Dump or restore every app table as JSON (no pg_dump needed).
//   node --env-file=.env prisma/backup.js dump            -> prisma/backups/<timestamp>.json
//   node --env-file=.env prisma/backup.js restore <file>  -> wipes app tables, reloads the file
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Parents before children, so restore can insert in this order.
const TABLES = [
  'users', 'saved_profiles', 'events', 'event_organizers', 'event_staff',
  'checkpoints', 'checkpoint_staff', 'tickets', 'attendance_logs',
  'certificate_templates', 'issued_certificates',
];
const client = new PrismaClient();

async function dump() {
  const out = {};
  for (const t of TABLES) {
    const [{ rows }] = await client.$queryRawUnsafe(
      `select coalesce(json_agg(x), '[]'::json) as rows from "public"."${t}" x`,
    );
    out[t] = rows;
    console.log(`${t}: ${rows.length}`);
  }
  const dir = path.join(__dirname, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(out));
  console.log(`Saved ${file}`);
}

async function restore(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  await client.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(
        `truncate ${TABLES.map((t) => `"public"."${t}"`).join(', ')} cascade`,
      );
      for (const t of TABLES) {
        const rows = data[t] ?? [];
        // checkpoints.parentId points at other checkpoints; parents sort first when parentId is null.
        if (t === 'checkpoints') rows.sort((a, b) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0));
        if (rows.length) {
          await tx.$executeRawUnsafe(
            `insert into "public"."${t}" select * from json_populate_recordset(null::"public"."${t}", $1::json)`,
            JSON.stringify(rows),
          );
        }
        console.log(`${t}: ${rows.length}`);
      }
    },
    { timeout: 120_000 },
  );
}

const [cmd, file] = process.argv.slice(2);
(cmd === 'restore' ? restore(file) : dump())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => client.$disconnect());
