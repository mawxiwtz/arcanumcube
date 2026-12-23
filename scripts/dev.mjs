import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const debug = args.includes('-d') || args.includes('--debug');
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const child = spawn(process.execPath, [vite, ...args.filter((arg) => arg !== '-d' && arg !== '--debug')], {
    stdio: 'inherit',
    env: { ...process.env, ARCANUMCUBE_SCAN_DEBUG: debug ? '1' : '0' },
});
child.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
});
child.on('exit', (code) => {
    process.exitCode = code ?? 0;
});
