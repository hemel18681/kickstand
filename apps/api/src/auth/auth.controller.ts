import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { AppConfig, CONFIG } from '../config';
import { Public } from '../common/decorators';
import { clientIp, CurrentUser } from '../common/request';
import type { AppRequest, SessionUser } from '../common/request';
import { emailSchema, enteredPasswordSchema, nameSchema, parseBody, passwordSchema } from '../common/validation';
import { authRateLimit } from '../common/throttle';
import { AuthService } from './auth.service';
import { SessionsService } from './sessions.service';

/** A profile photo the browser has already shrunk: a PNG, JPEG or WebP data URL, at most about 65 KB once decoded. */
const avatarSchema = z
  .string()
  .max(90_000, 'Use a smaller picture')
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Use a PNG, JPG or WebP picture');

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
    const { email, password } = parseBody(z.object({ email: emailSchema, password: enteredPasswordSchema }), body);
    const result = await this.auth.signIn(email, password, this.meta(req));
    if (result.kind === 'two-factor') return { twoFactorRequired: true, ticket: result.ticket };
    this.setCookie(res, result.token);
    return this.auth.me(result.user);
  }

  /** The code step of two-step sign-in. The ticket came from sign-in and lasts 10 minutes. */
  @Public()
  @AuthThrottle()
  @HttpCode(200)
  @Post('sign-in/2fa')
  async signInCode(@Body() body: unknown, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const { ticket, code } = parseBody(z.object({ ticket: z.string().min(1, 'Sign in again').max(100), code: z.string().trim().min(6, 'Enter the 6-digit code').max(20) }), body);
    const { user, token } = await this.auth.signInSecondStep(ticket, code, this.meta(req));
    this.setCookie(res, token);
    return this.auth.me(user);
  }

  /** Hosted demo only (PUBLIC_DEMO=true): one click signs in as a seeded person. */
  @Public()
  @AuthThrottle()
  @HttpCode(200)
  @Post('demo-sign-in')
  async demoSignIn(@Body() body: unknown, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    if (!this.config.publicDemo) throw new NotFoundException();
    const { email } = parseBody(z.object({ email: emailSchema }), body);
    const { user, token } = await this.auth.demoSignIn(email, this.meta(req));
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
    const changes = parseBody(z.object({ name: nameSchema.optional(), avatarUrl: avatarSchema.nullable().optional() }), body);
    return this.auth.updateProfile(user, changes);
  }

  /** Deletes the account for good. POST so the password travels in a JSON body. */
  @AuthThrottle()
  @HttpCode(204)
  @Post('delete-account')
  async deleteAccount(@CurrentUser() user: SessionUser, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const { password } = parseBody(z.object({ password: enteredPasswordSchema }), body);
    await this.auth.deleteAccount(user, password);
    res.clearCookie(this.config.session.cookieName, { path: '/' });
  }

  @Get('sessions')
  listSessions(@CurrentUser() user: SessionUser, @Req() req: AppRequest) {
    return this.sessions.list(user.id, req.sessionTokenHash);
  }

  @HttpCode(204)
  @Delete('sessions/:id')
  async revokeSession(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!(await this.sessions.revokeById(user.id, id))) throw new NotFoundException('That sign-in was not found');
  }

  @HttpCode(200)
  @Post('2fa/setup')
  startTwoFactor(@CurrentUser() user: SessionUser) {
    return this.auth.startTwoFactor(user);
  }

  @AuthThrottle()
  @HttpCode(200)
  @Post('2fa/enable')
  enableTwoFactor(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { code } = parseBody(z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }), body);
    return this.auth.enableTwoFactor(user, code);
  }

  @AuthThrottle()
  @HttpCode(204)
  @Post('2fa/disable')
  async disableTwoFactor(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { password } = parseBody(z.object({ password: enteredPasswordSchema }), body);
    await this.auth.disableTwoFactor(user, password);
  }

  @AuthThrottle()
  @HttpCode(200)
  @Post('2fa/recovery-codes')
  recoveryCodes(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { password } = parseBody(z.object({ password: enteredPasswordSchema }), body);
    return this.auth.newRecoveryCodes(user, password);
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
    const { token } = parseBody(z.object({ token: z.string().min(1, 'This link is missing its code. Open the link from the email again.').max(100) }), body);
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
    const { token, password } = parseBody(z.object({ token: z.string().min(1, 'This link is missing its code. Open the link from the email again.').max(100), password: passwordSchema }), body);
    const { user, token: session } = await this.auth.resetPassword(token, password, this.meta(req));
    if (!user || !session) return { signInAgain: true };
    this.setCookie(res, session);
    return this.auth.me(user);
  }

  @AuthThrottle()
  @HttpCode(204)
  @Post('change-password')
  async changePassword(@CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { currentPassword, newPassword } = parseBody(
      z.object({ currentPassword: enteredPasswordSchema, newPassword: passwordSchema }),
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
