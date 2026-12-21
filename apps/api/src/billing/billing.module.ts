import { Global, Module } from '@nestjs/common';
import Stripe from 'stripe';
import { AppConfig, CONFIG } from '../config';
import { DB, Db } from '../db/db';
import { BILLING_PROVIDER } from './billing.provider';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { FakeBillingProvider } from './fake.provider';
import { StripeBillingProvider } from './stripe.provider';

@Global()
@Module({
  controllers: [BillingController],
  providers: [
    BillingService,
    {
      provide: BILLING_PROVIDER,
      inject: [CONFIG, DB],
      useFactory: (config: AppConfig, db: Db) =>
        config.billing.provider === 'stripe'
          ? new StripeBillingProvider(new Stripe(config.billing.stripeSecretKey!), config.billing.stripeWebhookSecret!, config.billing.prices)
          : new FakeBillingProvider(config.appUrl, db),
    },
  ],
  exports: [BillingService],
})
export class BillingModule {}
