import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorkoutsService } from './workouts.service';
import { WorkoutsResolver } from './workouts.resolver';

/**
 * Workouts module.
 * Manages workout plans, training days, and exercises for trainers.
 */
@Module({
  imports: [AuthModule],
  providers: [WorkoutsService, WorkoutsResolver],
})
export class WorkoutsModule {}
