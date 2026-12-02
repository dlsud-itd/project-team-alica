import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const schemaPath = join(root, 'prisma', 'schema.prisma');
const clientIndexPath = join(root, 'node_modules', '.prisma', 'client', 'index.js');
const prismaBin = join(root, 'node_modules', 'prisma', 'build', 'index.js');

function isClientUpToDate() {
  if (!existsSync(schemaPath) || !existsSync(clientIndexPath)) return false;
  return statSync(clientIndexPath).mtimeMs >= statSync(schemaPath).mtimeMs;
}

const result = spawnSync(process.execPath, [prismaBin, 'generate'], {
  cwd: root,
  encoding: 'utf8',
});

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

if (result.status === 0) {
  process.exit(0);
}

const combinedOutput = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
const isWindowsEngineLock =
  process.platform === 'win32' &&
  /EPERM:.*query_engine-windows\.dll\.node/i.test(combinedOutput);

if (isWindowsEngineLock && isClientUpToDate()) {
  console.warn(
    '[ensure-prisma-client] Prisma query engine DLL is currently locked by another running Node process; continuing with the updated client types.',
  );
  process.exit(0);
}

process.exit(result.status ?? 1);
