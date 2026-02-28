import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AvailabilityService } from './availability.service';
import { AvailabilityResolver } from './availability.resolver';

/**
 * Availability module.
 * Handles trainer availability slots, client bookings, and recurring slot expansion via RRULE.
 */
@Module({
  imports: [AuthModule],
  providers: [AvailabilityService, AvailabilityResolver],
})
export class AvailabilityModule {}
