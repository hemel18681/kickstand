import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { AppConfig, CONFIG } from './config';
import { AuthGuard, OrgGuard } from './common/guards';
import { defaultRateLimit } from './common/throttle';
import { FriendlyThrottlerGuard } from './common/throttler.guard';
import { DbModule } from './db/db.module';
import { DevelopersModule } from './developers/developers.module';
import { ConfigController } from './config.controller';
import { HealthController } from './health.controller';
import { MailModule } from './mail/mail.module';
import { OrgsModule } from './orgs/orgs.module';

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        // Per-IP limits, kept in memory. Use @nestjs/throttler's Redis storage when running more than one instance.
        ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60_000, limit: defaultRateLimit }] }),
        DbModule,
        AuditModule,
        MailModule,
        BillingModule,
        OrgsModule,
        AuthModule,
        AdminModule,
        DevelopersModule,
      ],
      controllers: [HealthController, ConfigController],
      providers: [
        { provide: CONFIG, useValue: config },
        // Order matters: rate limit first, then who you are, then which workspace you may touch.
        { provide: APP_GUARD, useClass: FriendlyThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: OrgGuard },
      ],
      exports: [CONFIG],
    };
  }
}
