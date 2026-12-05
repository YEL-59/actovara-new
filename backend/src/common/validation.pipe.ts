import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';
import type { ErrorSource } from './error.filter';

export function toErrorSources(errors: ValidationError[], prefix = ''): ErrorSource[] {
  return errors.flatMap((error) => {
    const path = prefix ? `${prefix}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map((message) => ({ path, message }));
    return [...own, ...toErrorSources(error.children ?? [], path)];
  });
}

/** Unknown fields are rejected (docs/08, common errors). */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => {
      const errorSources = toErrorSources(errors);
      return new BadRequestException({ message: errorSources[0]?.message ?? 'Validation failed', errorSources });
    },
  });
}
