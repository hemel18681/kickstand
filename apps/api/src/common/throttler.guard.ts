import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';
import type { ThrottlerLimitDetail } from '@nestjs/throttler';

/** The stock guard answers "ThrottlerException: Too Many Requests"; people need to know how long to wait. */
@Injectable()
export class FriendlyThrottlerGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(_ctx: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    throw new ThrottlerException(tooManyMessage(detail.timeToBlockExpire || detail.timeToExpire));
  }
}

export function tooManyMessage(seconds: number | undefined): string {
  const s = Math.max(1, Math.ceil(seconds || 60));
  return `Too many tries. Try again in ${s} second${s === 1 ? '' : 's'}.`;
}
