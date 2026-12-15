import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';

/** Work that continues after the response is sent. Shutdown waits for it. */
@Injectable()
export class BackgroundTasks implements OnApplicationShutdown {
  private readonly logger = new Logger('Background');
  private readonly running = new Set<Promise<void>>();

  run(name: string, work: () => Promise<unknown>): void {
    const task: Promise<void> = new Promise<void>((resolve) => setImmediate(resolve))
      .then(work)
      .then(() => undefined)
      .catch((error: unknown) => this.logger.error({ task: name, err: error }, 'Background task failed'))
      .finally(() => this.running.delete(task));
    this.running.add(task);
  }

  async idle(): Promise<void> {
    while (this.running.size) await Promise.all(this.running);
  }

  onApplicationShutdown(): Promise<void> {
    return this.idle();
  }
}
