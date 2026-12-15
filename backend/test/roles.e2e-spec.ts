/**
 * Roles and tenant context (task 3.5). Feature routes do not exist yet, so a probe controller stands in
 * for them. Every real route is also checked against the access table in docs/14. Rolled back at the end.
 */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Body, Controller, Get, Post, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/password';
import { DbContext, runInContext } from '../src/database/db-context';
import { PrismaService } from '../src/database/prisma.service';
import type { Role } from '../src/generated/prisma/client';
import { IS_PUBLIC } from '../src/modules/auth/public.decorator';
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { ORG_ADMIN, ORG_USERS, PLATFORM_ADMIN, Roles, ROLES, Tenant } from '../src/modules/auth/roles';
import { openSandbox } from './support/sandbox';

const PASSWORD = 'correct-horse-battery-42';
const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;

class ProbeDto {
  @IsString()
  note!: string;
}

@Controller('probe')
class ProbeController {
  constructor(private readonly prisma: PrismaService) {}

  private users(context: DbContext) {
    return runInContext(this.prisma, context, async (tx) => (await tx.user.findMany({ select: { orgId: true } })).map((u) => u.orgId));
  }

  @Roles(...ORG_USERS) @Get('org')
  org(@Tenant() tenant: DbContext) { return this.users(tenant); }

  @Roles(...ORG_USERS) @Post('org')
  // The body is declared so that unknown fields are validated.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  write(@Tenant() tenant: DbContext, @Body() _body: ProbeDto) { return this.users(tenant); }

  @Roles(...ORG_ADMIN) @Get('admin')
  admin() { return 'ok'; }

  @Roles(...PLATFORM_ADMIN) @Get('platform')
  platform() { return 'ok'; }

  @Roles(...PLATFORM_ADMIN) @Get('platform-tenant')
  misused(@Tenant() tenant: DbContext) { return tenant; }

  @Get('undeclared')
  undeclared() { return 'ok'; }
}

describe('roles and tenant context', () => {
  let box: Awaited<ReturnType<typeof openSandbox>>;
  let app: NestExpressApplication;
  const mine = randomUUID();
  const theirs = randomUUID();
  const run = randomUUID().slice(0, 8);
  const sessions = {} as Record<Role, { cookie: string; csrf: string }>;
  const ids = {} as Record<Role, string>;
  const roles: Role[] = ['platform_admin', 'org_admin', 'manager'];

  beforeAll(async () => {
    box = await openSandbox();
    const passwordHash = await hashPassword(PASSWORD);
    await box.use({ scope: 'platform' });
    for (const id of [mine, theirs]) {
      await box.tx.organisation.create({ data: { id, name: 'T', email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 9 } });
    }
    await box.tx.user.create({ data: { orgId: theirs, name: 'other', email: `other-${run}@x.test`, role: 'org_admin', status: 'active', passwordHash, notificationPrefs: {} } });
    for (const role of roles) {
      ids[role] = (await box.tx.user.create({ data: { orgId: role === 'platform_admin' ? null : mine, name: role, email: `${role}-${run}@x.test`, role, status: 'active', passwordHash, notificationPrefs: {} } })).id;
    }
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, DiscoveryModule], controllers: [ProbeController] })
      .overrideProvider(PrismaService).useValue(box.prisma)
      .overrideProvider(RateLimiter).useValue({ hit: () => null })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    for (const role of roles) {
      const res = await request(app.getHttpServer()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: `${role}-${run}@x.test`, password: PASSWORD }).expect(200);
      const cookie = String(res.headers['set-cookie']).split(';')[0];
      const csrf = (await request(app.getHttpServer()).get('/api/auth/csrf').set('Cookie', cookie).expect(200)).body.data.csrfToken;
      sessions[role] = { cookie, csrf };
    }
  });

  afterAll(async () => {
    await app?.close();
    await box?.close();
  });

  const get = (path: string, role?: Role) => {
    const call = request(app.getHttpServer()).get(`/api${path}`);
    return role ? call.set('Cookie', sessions[role].cookie) : call;
  };
  const post = (path: string, role: Role) =>
    request(app.getHttpServer()).post(`/api${path}`).set('Cookie', sessions[role].cookie).set('X-CSRF-Token', sessions[role].csrf);

  /** endpoint, platform_admin, org_admin, manager, no session */
  const MATRIX: [string, number, number, number, number][] = [
    ['/auth/me', 200, 200, 200, 401],
    ['/auth/csrf', 200, 200, 200, 401],
    ['/health', 200, 200, 200, 200],
    ['/probe/org', 403, 200, 200, 401],
    ['/probe/admin', 403, 200, 403, 401],
    ['/probe/platform', 200, 403, 403, 401],
    ['/probe/undeclared', 403, 403, 403, 401],
  ];

  describe.each(MATRIX)('GET %s', (path, platform, admin, manager, anonymous) => {
    it.each([['platform_admin', platform], ['org_admin', admin], ['manager', manager]] as const)('%s gets %i', async (role, status) => {
      const res = await get(path, role);
      // The stand-in database cannot answer the health query, so only "not refused" is checked here.
      // The health responses themselves are tested in health.e2e-spec.ts.
      if (path === '/health') expect([401, 403]).not.toContain(res.status);
      else expect(res.status).toBe(status);
    });

    it(`without a session gets ${anonymous}`, async () => {
      const res = await get(path);
      if (path === '/health') expect([401, 403]).not.toContain(res.status);
      else expect(res.status).toBe(anonymous);
    });
  });

  describe('every real route matches docs/14', () => {
    const table = readFileSync(join(__dirname, '../../docs/14-access-rules.md'), 'utf8').split('## 5.')[1].split('## 6.')[0];
    const rows = new Map(
      [...table.matchAll(/^\| `(\w+) ([^`]+)` \|(.+)\|\s*$/gm)].map((m) => [`${m[1]} ${m[2]}`, m[3].split('|').map((c) => c.trim())]),
    );

    it('has the access the table gives it', () => {
      const discovery = app.get(DiscoveryService);
      const scanner = new MetadataScanner();
      const checked: string[] = [];
      for (const { instance, metatype } of discovery.getControllers()) {
        if (!instance || metatype === ProbeController) continue;
        const prototype = Object.getPrototypeOf(instance);
        for (const name of scanner.getAllMethodNames(prototype)) {
          const handler = prototype[name];
          const path = Reflect.getMetadata(PATH_METADATA, handler);
          if (path === undefined) continue;
          const verb = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)];
          const full = `/${Reflect.getMetadata(PATH_METADATA, metatype!)}/${path}`.replace(/\/+/g, '/').replace(/\/$/, '');
          const route = `${verb} ${full}`;
          // A route with a query variant in the table (GET /team?status=active) admits the roles of both rows.
          const variants = [...rows].filter(([key]) => key === route || key.startsWith(`${route}?`)).map(([, cells]) => cells);
          const row = rows.get(route);
          expect({ route, documented: !!row }).toEqual({ route, documented: true });
          const isPublic = !!(Reflect.getMetadata(IS_PUBLIC, handler) ?? Reflect.getMetadata(IS_PUBLIC, metatype!));
          expect({ route, public: isPublic }).toEqual({ route, public: row![3] !== '-' });
          if (!isPublic) {
            const declared: Role[] = Reflect.getMetadata(ROLES, handler) ?? Reflect.getMetadata(ROLES, metatype!) ?? [];
            expect({ route, roles: roles.map((r) => declared.includes(r)) }).toEqual({ route, roles: [0, 1, 2].map((i) => variants.some((c) => c[i].startsWith('Yes'))) });
          }
          checked.push(route);
        }
      }
      expect(checked.sort()).toEqual([
        'DELETE /properties/:id/cover',
        'GET /actions',
        'GET /actions/:id',
        'GET /actions/:id/external-links',
        'GET /actions/:id/files/:fileId',
        'GET /admin/organisations',
        'GET /audit-events',
        'GET /auth/csrf',
        'GET /auth/me',
        'GET /auth/tokens/:token',
        'GET /certificates',
        'GET /certificates/:id/file',
        'GET /certificates/:id/history',
        'GET /certificates/summary',
        'GET /compliance-types',
        'GET /dashboard',
        'GET /files/:signedToken',
        'GET /health',
        'GET /imports',
        'GET /notifications/log',
        'GET /notifications/preferences',
        'GET /properties',
        'GET /properties/:id',
        'GET /properties/:id/requirements',
        'GET /properties/:id/share-links',
        'GET /public/action-links/:token',
        'GET /public/action-links/:token/files/:fileId',
        'GET /reports',
        'GET /reports/:id',
        'GET /reports/:id/file',
        'GET /settings/notifications',
        'GET /settings/organisation',
        'GET /share-links/:id/accesses',
        'GET /team',
        'PATCH /actions/:id',
        'PATCH /admin/organisations/:id',
        'PATCH /compliance-types/:id',
        'PATCH /notifications/preferences',
        'PATCH /properties/:id',
        'PATCH /requirements/:id',
        'PATCH /settings/notifications',
        'PATCH /settings/organisation',
        'PATCH /team/:userId',
        'POST /actions',
        'POST /actions/:id/attachments',
        'POST /actions/:id/evidence',
        'POST /actions/:id/external-links',
        'POST /actions/:id/reopen',
        'POST /actions/:id/request-verification',
        'POST /actions/:id/updates',
        'POST /actions/:id/verify',
        'POST /admin/organisations',
        'POST /auth/accept-invite',
        'POST /auth/forgot-password',
        'POST /auth/login',
        'POST /auth/logout',
        'POST /auth/reset-password',
        'POST /certificates',
        'POST /compliance-types',
        'POST /external-links/:id/revoke',
        'POST /imports/:type/commit',
        'POST /imports/:type/preview',
        'POST /properties',
        'POST /properties/:id/archive',
        'POST /properties/:id/cover',
        'POST /properties/:id/restore',
        'POST /properties/:id/share-links',
        'POST /public/action-links/:token/comments',
        'POST /public/action-links/:token/complete',
        'POST /public/action-links/:token/evidence',
        'POST /public/share/:token',
        'POST /public/unsubscribe/:token',
        'POST /reports',
        'POST /share-links/:id/revoke',
        'POST /team/:userId/resend-invite',
        'POST /team/invite',
      ]);
    });
  });

  describe('the organisation comes only from the session', () => {
    const organisations = (res: request.Response) => [...new Set(res.body.data as string[])];

    it('shows the signed-in organisation', async () => {
      expect(organisations(await get('/probe/org', 'manager').expect(200))).toEqual([mine]);
    });

    it.each(['orgId', 'organisationId', 'org_id'])('ignores a forged %s in the query', async (key) => {
      expect(organisations(await get(`/probe/org?${key}=${theirs}`, 'manager').expect(200))).toEqual([mine]);
    });

    it('ignores forged headers and cookies', async () => {
      const res = await get('/probe/org')
        .set('Cookie', `${sessions.manager.cookie}; orgId=${theirs}`)
        .set('X-Org-Id', theirs)
        .set('X-Organisation-Id', theirs)
        .expect(200);
      expect(organisations(res)).toEqual([mine]);
    });

    it.each(['orgId', 'organisationId'])('rejects a forged %s in a body', async (key) => {
      const res = await post('/probe/org', 'manager').send({ note: 'x', [key]: theirs }).expect(400);
      expect(res.body.errorSources[0].path).toBe(key);
      expect(organisations(await post('/probe/org', 'manager').send({ note: 'x' }).expect(201))).toEqual([mine]);
    });

    it('rejects a forged organisation at sign-in', async () => {
      await request(app.getHttpServer()).post('/api/auth/login').set('Origin', ORIGIN)
        .send({ email: `manager-${run}@x.test`, password: PASSWORD, orgId: theirs }).expect(400);
    });

    it('gives a platform administrator no tenant context, even if a route asks for one', async () => {
      await get(`/probe/platform-tenant?orgId=${theirs}`, 'platform_admin').expect(403);
    });
  });

  describe('role changes', () => {
    it('apply to an open session at once', async () => {
      await get('/probe/admin', 'manager').expect(403);
      await box.use({ scope: 'tenant', orgId: mine });
      await box.tx.user.update({ where: { id: ids.manager }, data: { role: 'org_admin' } });
      await get('/probe/admin', 'manager').expect(200);
      await box.use({ scope: 'tenant', orgId: mine });
      await box.tx.user.update({ where: { id: ids.manager }, data: { role: 'manager' } });
      await get('/probe/admin', 'manager').expect(403);
    });
  });
});
