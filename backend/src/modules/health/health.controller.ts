import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { Health, HealthService } from './health.service';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  check(): Promise<Health> {
    return this.health.check();
  }
}
