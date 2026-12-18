import { SkipThrottle } from '@nestjs/throttler';
import { Body, Controller, Get, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { CurrentOrg, CurrentUser, clientIp } from '../common/request';
import type { AppRequest, OrgContext, SessionUser } from '../common/request';
import { OrgRoles, Public, RequireVerified } from '../common/decorators';
import { parseBody } from '../common/validation';
import { BillingService } from './billing.service';
import { PLANS } from './plans';

@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @Get('billing/plans')
  plans() {
    return Object.values(PLANS);
  }

  @Get('orgs/:orgId/billing')
  summary(@CurrentOrg() org: OrgContext) {
    return this.billing.summary(org.id);
  }

  @OrgRoles('owner')
  @RequireVerified()
  @Post('orgs/:orgId/billing/checkout')
  checkout(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { plan } = parseBody(z.object({ plan: z.enum(['pro', 'business']) }), body);
    return this.billing.startCheckout(org, user, plan, clientIp(req));
  }

  @OrgRoles('owner')
  @HttpCode(200)
  @Post('orgs/:orgId/billing/portal')
  portal(@CurrentOrg() org: OrgContext) {
    return this.billing.openPortal(org.id);
  }

  /** Stripe calls this. Checked by signature on the raw body, not by session. */
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @Post('billing/webhook')
  async webhook(@Req() req: AppRequest, @Headers('stripe-signature') signature?: string) {
    const result = await this.billing.handleWebhook(req.rawBody, signature);
    return { received: true, result };
  }

  /** Offline demo only (BILLING_PROVIDER=fake): the console's fake checkout page calls this. */
  @HttpCode(200)
  @Post('billing/fake/complete')
  completeFake(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { sessionId } = parseBody(z.object({ sessionId: z.string().min(1) }), body);
    return this.billing.completeFakeCheckout(sessionId, user);
  }

  @HttpCode(200)
  @Post('billing/fake/cancel')
  async cancelFake(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { orgId } = parseBody(z.object({ orgId: z.string().uuid() }), body);
    await this.billing.cancelFake(orgId, user);
    return { ok: true };
  }
}
