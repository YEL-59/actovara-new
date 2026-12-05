import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BackgroundTasks } from '../../common/background';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfGuard } from './csrf.guard';
import { RateLimiter, RateLimitGuard } from './rate-limit';
import { SessionGuard } from './session.guard';
import { SessionService } from './session.service';

@Module({
  controllers: [AuthController, AccountController],
  providers: [
    AuthService,
    SessionService,
    AccountService,
    BackgroundTasks,
    RateLimiter,
    // Order matters: limit first, then identify the session, then check the write is genuine.
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
  exports: [SessionService, AccountService],
})
export class AuthModule {}
