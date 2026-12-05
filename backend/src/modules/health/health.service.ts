import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface Health {
  status: 'ok';
  database: 'up';
  uptime: number;
}

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<Health> {
    if (!(await this.prisma.isReachable())) {
      throw new ServiceUnavailableException({
        message: 'The database is unreachable.',
        errorSources: [{ path: 'database', message: 'down' }],
      });
    }
    return { status: 'ok', database: 'up', uptime: Math.round(process.uptime()) };
  }
}
