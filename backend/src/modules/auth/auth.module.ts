import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BackgroundTasks } from '../../common/background';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionGuard } from './session.guard';
import { SessionService } from './session.service';

@Module({
  controllers: [AuthController, AccountController],
  providers: [AuthService, SessionService, AccountService, BackgroundTasks, { provide: APP_GUARD, useClass: SessionGuard }],
  exports: [SessionService, AccountService],
})
export class AuthModule {}
