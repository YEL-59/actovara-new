import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiResult } from '../../common/api-result';
import { BackgroundTasks } from '../../common/background';
import { requestInfo } from '../audit/request-info';
import { AcceptInviteDto, ForgotPasswordDto, ResetPasswordDto, TokenTypeDto } from './account.dto';
import { AccountService, TokenCheck } from './account.service';
import { setSessionCookie } from './cookies';
import { Public } from './public.decorator';
import { Sensitive } from './rate-limit';

export const RESET_REQUESTED = 'If an account exists for that email, a reset link is on its way.';

/** Opened without a session: rate limited, and writes must come from the application's Origin. */
@Public()
@Controller('auth')
export class AccountController {
  constructor(
    private readonly accounts: AccountService,
    private readonly background: BackgroundTasks,
  ) {}

  /** Answers before looking anything up, so neither the text nor the timing shows whether an account exists. */
  @Sensitive()
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() body: ForgotPasswordDto): ApiResult<null> {
    this.background.run('password-reset', () => this.accounts.requestReset(body.email));
    return new ApiResult(null, RESET_REQUESTED);
  }

  @Sensitive()
  @Get('tokens/:token')
  @Header('Cache-Control', 'no-store')
  checkToken(@Param('token') token: string, @Query() query: TokenTypeDto): Promise<TokenCheck> {
    return this.accounts.check(query.type, token);
  }

  @Sensitive()
  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body() body: ResetPasswordDto, @Req() req: Request): Promise<ApiResult<null>> {
    await this.accounts.resetPassword(body.token, body.password, requestInfo(req));
    return new ApiResult(null, 'Password updated. You can now sign in.');
  }

  @Sensitive()
  @Post('accept-invite')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async acceptInvite(@Body() body: AcceptInviteDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { sessionToken, user } = await this.accounts.acceptInvite(body, requestInfo(req), req.headers['user-agent'] ?? 'unknown');
    setSessionCookie(res, sessionToken);
    return new ApiResult({ user }, 'Welcome to Actovara');
  }
}
