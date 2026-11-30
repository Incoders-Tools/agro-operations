import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_ENV && process.env.NODE_ENV !== 'development' || process.env.LOCAL_PREVIEW !== '1') {
  console.error('Vista local no disponible: se requiere NODE_ENV=development y LOCAL_PREVIEW=1.');
  process.exit(1);
}
// The launcher picks a free port (tools/local-ports.ps1); 3200 keeps clear of other local apps that default to 3000.
const port = /^\d{2,5}$/.test(process.env.AGRO_WEB_PORT ?? '') ? process.env.AGRO_WEB_PORT : '3200';
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', port], {
  cwd: fileURLToPath(new URL('../', import.meta.url)),
  env: { ...process.env, NODE_ENV: 'development' },
  stdio: 'inherit',
});
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
