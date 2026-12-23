import { SkipThrottle } from '@nestjs/throttler';
import { Body, Controller, Get, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { CurrentOrg, CurrentUser, clientIp } from '../common/request';
import type { AppRequest, OrgContext, SessionUser } from '../common/request';
import { OrgRoles, Public, RequireVerified } from '../common/decorators';
import { parseBody } from '../common/validation';
import { BillingService } from './billing.service';
import { PLANS } from './plans';

const planSchema = z.enum(['free', 'pro', 'business'], { errorMap: () => ({ message: 'Choose Free, Pro or Business' }) });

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

  @OrgRoles('owner', 'admin')
  @Get('orgs/:orgId/billing/invoices')
  invoices(@CurrentOrg() org: OrgContext) {
    return this.billing.invoices(org.id);
  }

  @OrgRoles('owner')
  @Get('orgs/:orgId/billing/preview')
  preview(@CurrentOrg() org: OrgContext, @Query('plan') plan?: string) {
    const parsed = parseBody(z.object({ plan: planSchema }), { plan });
    return this.billing.preview(org.id, parsed.plan);
  }

  @OrgRoles('owner')
  @HttpCode(200)
  @Post('orgs/:orgId/billing/change-plan')
  changePlan(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Body() body: unknown, @Req() req: AppRequest) {
    const { plan } = parseBody(z.object({ plan: planSchema }), body);
    return this.billing.changePlan(org, user, plan, clientIp(req));
  }

  @OrgRoles('owner')
  @HttpCode(200)
  @Post('orgs/:orgId/billing/cancel')
  cancel(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Req() req: AppRequest) {
    return this.billing.cancel(org, user, clientIp(req));
  }

  @OrgRoles('owner')
  @HttpCode(200)
  @Post('orgs/:orgId/billing/resume')
  resume(@CurrentOrg() org: OrgContext, @CurrentUser() user: SessionUser, @Req() req: AppRequest) {
    return this.billing.resume(org, user, clientIp(req));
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
    const { sessionId } = parseBody(z.object({ sessionId: z.string().min(1, 'Missing checkout session') }), body);
    return this.billing.completeFakeCheckout(sessionId, user);
  }

  /** Offline demo portal: the billing account behind a demo customer id, for its owner. */
  @Get('billing/fake/customer')
  fakeCustomer(@CurrentUser() user: SessionUser, @Query('customer') customer = '') {
    return this.billing.fakeCustomerOrg(customer.slice(0, 100), user);
  }

  /** Offline demo only: ends the subscription today, as if the paid period had run out. */
  @HttpCode(200)
  @Post('billing/fake/cancel')
  async cancelFake(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { orgId } = parseBody(z.object({ orgId: z.string().uuid() }), body);
    await this.billing.cancelFake(orgId, user);
    return { ok: true };
  }
}
