import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BackgroundTasks } from '../../common/background';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfGuard } from './csrf.guard';
import { RateLimiter, RateLimitGuard } from './rate-limit';
import { RolesGuard } from './roles.guard';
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
    // Order matters: limit, identify the session, check the write is genuine, then check the role.
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [SessionService, AccountService, BackgroundTasks, RateLimiter],
})
export class AuthModule {}
