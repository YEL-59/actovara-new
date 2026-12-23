import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface Health {
  status: 'ok';
  database?: 'up';
  uptime?: number;
}

/** Public environments (production, staging) get only the status. Internal details stay out of public responses (QA-021). */
const isPublicEnv = (): boolean => ['production', 'staging'].includes(process.env.NODE_ENV ?? '');

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<Health> {
    if (!(await this.prisma.isReachable())) {
      if (isPublicEnv()) throw new ServiceUnavailableException({ message: 'Service unavailable.' });
      throw new ServiceUnavailableException({
        message: 'The database is unreachable.',
        errorSources: [{ path: 'database', message: 'down' }],
      });
    }
    if (isPublicEnv()) return { status: 'ok' };
    return { status: 'ok', database: 'up', uptime: Math.round(process.uptime()) };
  }
}
