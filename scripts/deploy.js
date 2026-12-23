'use strict';

/**
 * Deploys the current working tree to the staging server.
 *
 *   npm run deploy
 *
 * What it does:
 *   1. Packs the app code (no secrets, no node_modules, no client inputs).
 *   2. Uploads it over SSH with the deploy key.
 *   3. On the server: extracts it, installs packages, runs migrations, builds,
 *      restarts the API and web services, and checks the public URLs.
 *
 * Server-only files (backend/.env, frontend/.env.production.local) are never
 * packed, so a deploy never overwrites them.
 *
 * Optional env vars:
 *   DEPLOY_HOST     default 206.162.244.42
 *   DEPLOY_USER     default root
 *   DEPLOY_KEY      default ~/.ssh/actovara_deploy
 *   DEPLOY_KNOWN_HOSTS default ~/.ssh/actovara_known_hosts
 *   DEPLOY_DIR      default /opt/actovara
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const HOST = process.env.DEPLOY_HOST || '206.162.244.42';
const USER = process.env.DEPLOY_USER || 'root';
const HOME = os.homedir();
const KEY = process.env.DEPLOY_KEY || path.join(HOME, '.ssh', 'actovara_deploy');
const KNOWN_HOSTS = process.env.DEPLOY_KNOWN_HOSTS || path.join(HOME, '.ssh', 'actovara_known_hosts');
const REMOTE_DIR = process.env.DEPLOY_DIR || '/opt/actovara';
const TARGET = `${USER}@${HOST}`;
const ARCHIVE_NAME = 'actovara-deploy.tgz';

const SSH_OPTS = [
  '-i', KEY,
  '-o', 'IdentitiesOnly=yes',
  '-o', 'StrictHostKeyChecking=yes',
  '-o', `UserKnownHostsFile=${KNOWN_HOSTS}`,
];

const EXCLUDES = [
  'node_modules',
  '.git',
  '.next',
  'dist',
  'generated',
  'inputs',
  '.vscode',
  '.agents',
  '.claude',
  '*.tsbuildinfo',
  '.telegram-state.json',
  '.env',
  '.env.local',
  '.env.production.local',
];

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${cmd} exited with code ${result.status}`);
  }
}

function preflight() {
  if (!fs.existsSync(KEY)) {
    throw new Error(`Deploy key not found at ${KEY}. Create it with: ssh-keygen -t ed25519 -f "${KEY}" -N ""`);
  }
  if (!fs.existsSync(KNOWN_HOSTS)) {
    throw new Error(`Known-hosts file not found at ${KNOWN_HOSTS}. Pin the server host key first.`);
  }
}

function buildArchive() {
  const tmpDir = os.tmpdir();
  const archivePath = path.join(tmpDir, ARCHIVE_NAME);
  // Windows tar treats "C:" in a path as a remote host, so write by relative
  // name from the temp folder and pass the source folder with -C.
  const args = ['-czf', ARCHIVE_NAME];
  for (const pattern of EXCLUDES) args.push(`--exclude=${pattern}`);
  args.push('-C', ROOT, '.');
  console.log('> Packing app code');
  const result = spawnSync('tar', args, { cwd: tmpDir, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`tar exited with code ${result.status}`);
  const sizeMb = (fs.statSync(archivePath).size / 1024 / 1024).toFixed(1);
  console.log(`  archive: ${archivePath} (${sizeMb} MB)`);
  return archivePath;
}

function upload(archivePath) {
  console.log(`> Uploading to ${TARGET}`);
  run('scp', [...SSH_OPTS, archivePath, `${TARGET}:/tmp/${ARCHIVE_NAME}`]);
}

// Runs on the server. `set -e` stops at the first failure, so the running
// services are only restarted after the new build succeeds.
const REMOTE_SCRIPT = `
set -e
cd ${REMOTE_DIR}
tar xzf /tmp/${ARCHIVE_NAME} -C ${REMOTE_DIR}
rm -f /tmp/${ARCHIVE_NAME}
echo '> Backend: install, migrate, build'
cd ${REMOTE_DIR}/backend
npm ci --no-audit --no-fund
npx prisma migrate deploy
npm run build
echo '> Frontend: install, build'
cd ${REMOTE_DIR}/frontend
npm ci --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 npm run build
echo '> Restarting services'
sudo systemctl restart actovara-api actovara-web
sleep 6
sudo systemctl is-active actovara-api actovara-web
echo '> Health checks'
curl -s -o /dev/null -w 'api  %{http_code}\\n' http://127.0.0.1:5000/api/health
curl -s -o /dev/null -w 'web  %{http_code}\\n' http://127.0.0.1:3000/login
`;

function remoteDeploy() {
  console.log('> Installing and restarting on the server');
  const result = spawnSync('ssh', [...SSH_OPTS, TARGET, 'bash -s'], {
    input: REMOTE_SCRIPT,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Remote deploy failed (exit ${result.status}). The previous version is still running if the build did not finish.`);
  }
}

function main() {
  preflight();
  const archive = buildArchive();
  upload(archive);
  fs.rmSync(archive, { force: true });
  remoteDeploy();
  console.log('\nDeploy finished. App: http://' + HOST + '/login');
}

try {
  main();
} catch (error) {
  console.error(`\nDeploy failed: ${error.message}`);
  process.exit(1);
}

