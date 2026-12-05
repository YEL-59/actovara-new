process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:1/test';
process.env.LOG_LEVEL = 'silent';

import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';

describe('GET /api/health', () => {
  let app: NestExpressApplication;
  const database = { isReachable: jest.fn<Promise<boolean>, []>() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(database)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns 200 in the success envelope when the database is up', async () => {
    database.isReachable.mockResolvedValue(true);
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body).toMatchObject({ success: true, statusCode: 200, data: { status: 'ok', database: 'up' } });
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('returns 503 in the error envelope when the database is down', async () => {
    database.isReachable.mockResolvedValue(false);
    const res = await request(app.getHttpServer()).get('/api/health').set('X-Request-Id', 'abcd-1234-efgh').expect(503);
    expect(res.body).toMatchObject({ success: false, statusCode: 503, requestId: 'abcd-1234-efgh' });
  });

  it('hides details of unexpected errors', async () => {
    database.isReachable.mockRejectedValue(new Error('password=hunter2'));
    const res = await request(app.getHttpServer()).get('/api/health').expect(500);
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  it('returns 404 in the error envelope for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/nothing').expect(404);
    expect(res.body.success).toBe(false);
  });
});
