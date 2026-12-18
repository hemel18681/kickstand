import { HttpException, HttpStatus } from '@nestjs/common';

/** 402: the plan's seat limit is reached. The console shows an upgrade button for this status. */
export class SeatLimitException extends HttpException {
  constructor(message: string) {
    super({ statusCode: HttpStatus.PAYMENT_REQUIRED, error: 'Seat limit reached', message }, HttpStatus.PAYMENT_REQUIRED);
  }
}
