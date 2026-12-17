'use strict';

/**
 * Writes an OpenAPI 3.0 description of the NestJS routes to docs/openapi/actovara-api.json.
 *
 *   node scripts/export-openapi.js
 *
 * It reads the controller decorators (@Controller, @Get/@Post/..., @Roles, @Public), so the paths,
 * methods, roles and auth rules match the code. Rules inside handler bodies are listed in EXTRA_NOTES;
 * object-level rules (which property or action a user can see) live in the services and are not listed.
 * Request and response body schemas are NOT inferred:
 * the envelope is shown, and the field-level detail stays in docs/08-api-contract.md.
 * The file is for QA and developers. Do not publish it on a public URL (see docs/QA_AUTH_CONTRACT.md).
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'backend', 'src');
const OUT = path.join(ROOT, 'docs', 'openapi', 'actovara-api.json');
const SERVER = 'https://www.actovara.com';
const GLOBAL_PREFIX = 'api';

const ROLE_GROUPS = {
  ANY_USER: ['platform_admin', 'org_admin', 'manager'],
  ORG_USERS: ['org_admin', 'manager'],
  ORG_ADMIN: ['org_admin'],
  PLATFORM_ADMIN: ['platform_admin'],
};

/** Rules that live in handler bodies, not in decorators. Keep in step with the controllers. */
const EXTRA_NOTES = {
  'GET /api/team':
    'Managers get 403 unless the query has status=active (then only the assignee list is returned). Org admins get the full list.',
};

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.controller.ts')) out.push(full);
  }
  return out;
}

function parseRoles(args) {
  const roles = new Set();
  for (const raw of args.split(',').map((s) => s.trim().replace(/^\.\.\./, '')).filter(Boolean)) {
    if (ROLE_GROUPS[raw]) ROLE_GROUPS[raw].forEach((r) => roles.add(r));
    else roles.add(raw.replace(/['"]/g, ''));
  }
  return [...roles];
}

const joinPath = (...parts) =>
  '/' + parts.join('/').split('/').filter(Boolean).join('/');

/**
 * Decorators sit in front of a class or method in any order, so they are collected until the
 * declaration line and read together. Parameter decorators (indented, after "(") are skipped
 * because they never match the patterns below.
 */
function parseController(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const result = [];
  const tag = path.basename(file).replace('.controller.ts', '');
  const source = path.relative(ROOT, file).replace(/\\/g, '/');
  let prefix = '';
  let classRoles = null;
  let classPublic = false;
  let block = [];

  const rolesOf = (decs) => {
    const hit = decs.map((d) => d.match(/^@Roles\((.*)\)$/)).find(Boolean);
    return hit ? parseRoles(hit[1]) : null;
  };
  const isPublicIn = (decs) => decs.some((d) => /^@Public\(\)/.test(d));

  for (const raw of lines) {
    const t = raw.trim();
    const indent = raw.length - raw.trimStart().length;
    if (t.startsWith('@') && indent <= 2) {
      block.push(t);
      continue;
    }
    if (/^export class /.test(t)) {
      const ctl = block.find((d) => d.startsWith('@Controller('));
      const m = ctl && ctl.match(/^@Controller\((?:'([^']*)'|"([^"]*)")?\)/);
      prefix = m ? (m[1] ?? m[2] ?? '') : '';
      classRoles = rolesOf(block);
      classPublic = isPublicIn(block);
      block = [];
      continue;
    }
    // A method declaration line ends the decorator block for that method.
    if (block.length && /^(async\s+)?[A-Za-z_]\w*\s*\(/.test(t)) {
      const http = block.map((d) => d.match(/^@(Get|Post|Put|Patch|Delete)\((?:'([^']*)'|"([^"]*)")?\)/)).find(Boolean);
      if (http) {
        const own = rolesOf(block);
        const isPublic = isPublicIn(block) || classPublic;
        result.push({
          method: http[1].toLowerCase(),
          path: joinPath(GLOBAL_PREFIX, prefix, http[2] ?? http[3] ?? ''),
          roles: isPublic ? [] : (own ?? classRoles ?? []),
          isPublic,
          tag,
          source,
        });
      }
      block = [];
    }
  }
  return result;
}

function toOpenApiPath(p) {
  return p.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function buildSpec(ops) {
  const paths = {};
  for (const op of ops) {
    const key = toOpenApiPath(op.path);
    paths[key] ??= {};
    const params = [...op.path.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => ({
      name: m[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }));
    const unsafe = op.method !== 'get';
    const parameters = [...params];
    if (unsafe && !op.isPublic) {
      parameters.push({
        name: 'X-CSRF-Token',
        in: 'header',
        required: true,
        description: 'CSRF token from GET /api/auth/csrf (tied to the session).',
        schema: { type: 'string' },
      });
    }
    const responses = {
      200: { description: 'Success. Body: { success, statusCode, message, data }' },
    };
    if (!op.isPublic) {
      responses[401] = { description: 'Not signed in.' };
      responses[403] = { description: 'Role not allowed, or CSRF token / Origin missing or wrong.' };
    }
    responses[400] = { description: 'Validation error (errorSources lists the fields).' };
    responses[404] = { description: 'Not found, or not visible to this organisation.' };
    if (unsafe) responses[429] = { description: 'Rate limit reached.' };

    paths[key][op.method] = {
      tags: [op.tag],
      operationId: `${op.tag}_${op.method}_${op.path.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}`,
      summary: `${op.method.toUpperCase()} ${op.path}`,
      description: `Source: ${op.source}`,
      'x-roles': op.isPublic ? 'public' : op.roles,
      security: op.isPublic ? [] : [{ cookieAuth: [] }],
      parameters,
      responses,
    };
    if (unsafe) paths[key][op.method].description += '\nNeeds the Origin header to equal APP_URL.';
    const note = EXTRA_NOTES[`${op.method.toUpperCase()} ${op.path}`];
    if (note) paths[key][op.method].description += `\n${note}`;
  }

  return {
    openapi: '3.0.3',
    info: {
      title: 'Actovara API',
      version: '2.0.0',
      description:
        'Generated by scripts/export-openapi.js from the controller decorators. Paths, methods, roles and auth are exact. ' +
        'Request and response body schemas are not included: see docs/08-api-contract.md. ' +
        'Errors use the envelope { success: false, statusCode, message, errorSources, requestId }.',
    },
    servers: [{ url: SERVER }],
    components: {
      securitySchemes: {
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'actovara_session' },
      },
    },
    paths,
  };
}

function main() {
  const ops = walk(SRC)
    .flatMap(parseController)
    .sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  const spec = buildSpec(ops);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(spec, null, 2) + '\n');
  console.log(`Wrote ${ops.length} operations to ${path.relative(ROOT, OUT)}`);
}

main();
