const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = __dirname;
const dist = path.join(root, 'dist-homologacao');
const api = new URL(process.env.CONNECT_YLON_API_URL);

if (api.protocol !== 'https:' ||
    api.pathname !== '/api/v1' ||
    api.username || api.password || api.search || api.hash) {
    throw new Error('URL da API invalida.');
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

fs.cpSync(path.join(root, 'frontend'),
    path.join(dist, 'frontend'), { recursive: true });

for (const file of ['manifest.webmanifest', 'service-worker.js']) {
    fs.copyFileSync(path.join(root, file), path.join(dist, file));
}

const config = path.join(dist, 'frontend/assets/api-config.js');
const original = fs.readFileSync(config, 'utf8');

fs.writeFileSync(config,
    'window.CONNECT_YLON_API_URL = ' +
    JSON.stringify(api.href) + ';\n' + original);

const hash = crypto.createHash('sha256');

function hashFiles(dir) {
    for (const name of fs.readdirSync(dir).sort()) {
        const file = path.join(dir, name);
        if (fs.statSync(file).isDirectory()) {
            hashFiles(file);
        } else {
            hash.update(fs.readFileSync(file));
        }
    }
}

hashFiles(dist);

const sw = path.join(dist, 'service-worker.js');
const version = hash.digest('hex').slice(0, 16);

fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8')
    .replace(/const CACHE_NAME = .*?;/,
        "const CACHE_NAME = 'connect-ylon-shell-" + version + "';"));

console.log('BUILD HOMOLOGACAO OK');
