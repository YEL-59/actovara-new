import { Body, Controller, Get, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiResult } from '../../common/api-result';
import { requestInfo } from '../audit/request-info';
import { AuthContext, CurrentAuth } from './auth-context';
import { AuthService } from './auth.service';
import { clearSessionCookie, setSessionCookie } from './cookies';
import { LoginDto } from './login.dto';
import { Public } from './public.decorator';
import { Sensitive } from './rate-limit';
import { ANY_USER, Roles } from './roles';
import { REMEMBER_MS, SessionService } from './session.service';
import { AuthPayload } from './views';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Public()
  @Sensitive()
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(@Body() body: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<ApiResult<AuthPayload>> {
    const { token, payload } = await this.auth.login(body, requestInfo(req), req.headers['user-agent'] ?? 'unknown');
    // Without "remember me" the cookie ends with the browser session.
    setSessionCookie(res, token, body.remember ? REMEMBER_MS : undefined);
    return new ApiResult(payload, 'Signed in');
  }

  @Roles(...ANY_USER)
  @Post('logout')
  @HttpCode(200)
  async logout(@CurrentAuth() auth: AuthContext, @Res({ passthrough: true }) res: Response): Promise<ApiResult<null>> {
    await this.sessions.revoke(auth);
    clearSessionCookie(res);
    return new ApiResult(null, 'Signed out');
  }

  @Roles(...ANY_USER)
  @Get('csrf')
  csrf(@CurrentAuth() auth: AuthContext): { csrfToken: string } {
    return { csrfToken: auth.csrfSecret };
  }

  @Roles(...ANY_USER)
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentAuth() auth: AuthContext): Promise<AuthPayload> {
    return this.auth.me(auth);
  }
}
