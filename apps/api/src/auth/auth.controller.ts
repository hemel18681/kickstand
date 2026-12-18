import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { AppConfig, CONFIG } from '../config';
import { Public } from '../common/decorators';
import { clientIp, CurrentUser } from '../common/request';
import type { AppRequest, SessionUser } from '../common/request';
import { emailSchema, nameSchema, parseBody, passwordSchema } from '../common/validation';
import { authRateLimit } from '../common/throttle';
import { AuthService } from './auth.service';
import { SessionsService } from './sessions.service';

/** Tighter limit on routes that guess passwords or send email. */
const AuthThrottle = () => Throttle({ default: { limit: authRateLimit, ttl: 60_000 } });

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @AuthThrottle()
  @Post('sign-up')
  async signUp(@Body() body: unknown, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const input = parseBody(
      z.object({ name: nameSchema, email: emailSchema, password: passwordSchema, inviteToken: z.string().max(100).optional() }),
      body,
    );
    const { user, token } = await this.auth.signUp(input, this.meta(req));
    this.setCookie(res, token);
    return this.auth.me(user);
  }

  @Public()
  @AuthThrottle()
  @HttpCode(200)
  @Post('sign-in')
  async signIn(@Body() body: unknown, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const { email, password } = parseBody(z.object({ email: emailSchema, password: z.string().min(1).max(200) }), body);
    const { user, token } = await this.auth.signIn(email, password, this.meta(req));
    this.setCookie(res, token);
    return this.auth.me(user);
  }

  @Public()
  @HttpCode(204)
  @Post('sign-out')
  async signOut(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    if (req.sessionTokenHash) await this.sessions.revoke(req.sessionTokenHash);
    res.clearCookie(this.config.session.cookieName, { path: '/' });
  }

  @HttpCode(204)
  @Post('sign-out-everywhere')
  async signOutEverywhere(@CurrentUser() user: SessionUser, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revokeAll(user.id);
    res.clearCookie(this.config.session.cookieName, { path: '/' });
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser) {
    return this.auth.me(user);
  }

  @Patch('me')
  updateProfile(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { name } = parseBody(z.object({ name: nameSchema }), body);
    return this.auth.updateProfile(user, name);
  }

  @AuthThrottle()
  @HttpCode(204)
  @Post('resend-verification')
  async resend(@CurrentUser() user: SessionUser) {
    await this.auth.sendVerification(user);
  }

  @Public()
  @HttpCode(204)
  @Post('verify-email')
  async verify(@Body() body: unknown) {
    const { token } = parseBody(z.object({ token: z.string().min(1).max(100) }), body);
    await this.auth.verifyEmail(token);
  }

  @Public()
  @AuthThrottle()
  @HttpCode(202)
  @Post('forgot-password')
  async forgot(@Body() body: unknown) {
    const { email } = parseBody(z.object({ email: emailSchema }), body);
    await this.auth.forgotPassword(email);
    return { message: 'If that email has an account, a reset link is on its way.' };
  }

  @Public()
  @AuthThrottle()
  @HttpCode(200)
  @Post('reset-password')
  async reset(@Body() body: unknown, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const { token, password } = parseBody(z.object({ token: z.string().min(1).max(100), password: passwordSchema }), body);
    const { user, token: session } = await this.auth.resetPassword(token, password, this.meta(req));
    this.setCookie(res, session);
    return this.auth.me(user);
  }

  @AuthThrottle()
  @HttpCode(204)
  @Post('change-password')
  async changePassword(@CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { currentPassword, newPassword } = parseBody(
      z.object({ currentPassword: z.string().min(1).max(200), newPassword: passwordSchema }),
      body,
    );
    await this.auth.changePassword(user, req.sessionTokenHash!, currentPassword, newPassword);
  }

  private setCookie(res: Response, token: string) {
    res.cookie(this.config.session.cookieName, token, this.sessions.cookieOptions());
  }

  private meta(req: AppRequest) {
    return { userAgent: req.headers['user-agent'], ip: clientIp(req) };
  }
}
