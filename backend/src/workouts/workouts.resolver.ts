import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards, UnauthorizedException } from '@nestjs/common';
import { WorkoutsService } from './workouts.service';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { WorkoutPlanType } from '../graphql/types/workout-plan.type';
import { WorkoutDayType } from '../graphql/types/workout-day.type';
import { ExerciseType } from '../graphql/types/exercise.type';
import { CreateWorkoutPlanInput, UpdateWorkoutPlanInput } from '../graphql/inputs/workout-plan.input';
import { CreateWorkoutDayInput, UpdateWorkoutDayInput } from '../graphql/inputs/workout-day.input';
import { CreateExerciseInput, UpdateExerciseInput } from '../graphql/inputs/exercise.input';

/**
 * GraphQL resolver for workout plan management.
 * All queries and mutations are trainer-scoped — `trainerId` is always extracted from the JWT.
 */
@Resolver()
export class WorkoutsResolver {
  constructor(private readonly workoutsService: WorkoutsService) {}

  /** Returns all workout plans belonging to the authenticated trainer. */
  @Query(() => [WorkoutPlanType])
  @UseGuards(GqlAuthGuard)
  workoutPlans(@Context() context: { req: { user?: { sub: string } } }) {
    return this.workoutsService.listPlans(this.getTrainerId(context));
  }

  /**
   * Returns a single workout plan by ID.
   * @throws {ForbiddenException} if the plan belongs to a different trainer.
   */
  @Query(() => WorkoutPlanType)
  @UseGuards(GqlAuthGuard)
  workoutPlan(
    @Args('id') planId: string,
    @Context() context: { req: { user?: { sub: string } } },
  ) {
    return this.workoutsService.getPlan(planId, this.getTrainerId(context));
  }

  /** Creates a new workout plan for the authenticated trainer. */
  @Mutation(() => WorkoutPlanType)
  @UseGuards(GqlAuthGuard)
  async createWorkoutPlan(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('input') input: CreateWorkoutPlanInput,
  ) {
    return this.workoutsService.createPlan(this.getTrainerId(context), input);
  }

  /** Updates the `title` or `notes` of an existing workout plan. */
  @Mutation(() => WorkoutPlanType)
  @UseGuards(GqlAuthGuard)
  async updateWorkoutPlan(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('id') planId: string,
    @Args('input') input: UpdateWorkoutPlanInput,
  ) {
    return this.workoutsService.updatePlan(this.getTrainerId(context), planId, input);
  }

  /** Permanently deletes a workout plan and all of its days and exercises. */
  @Mutation(() => WorkoutPlanType)
  @UseGuards(GqlAuthGuard)
  async deleteWorkoutPlan(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('id') planId: string,
  ) {
    return this.workoutsService.deletePlan(this.getTrainerId(context), planId);
  }

  /** Returns all workout days in a plan, ordered by `dayOrder` ascending. */
  @Query(() => [WorkoutDayType])
  @UseGuards(GqlAuthGuard)
  workoutDays(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('planId') planId: string,
  ) {
    return this.workoutsService.listDays(this.getTrainerId(context), planId);
  }

  /** Adds a new day to the end of a workout plan. */
  @Mutation(() => WorkoutDayType)
  @UseGuards(GqlAuthGuard)
  async addWorkoutDay(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('planId') planId: string,
    @Args('input') input: CreateWorkoutDayInput,
  ) {
    return this.workoutsService.addDay(this.getTrainerId(context), planId, input);
  }

  /** Updates a workout day's `name`, `dayOrder`, or `muscleGroup`. */
  @Mutation(() => WorkoutDayType)
  @UseGuards(GqlAuthGuard)
  async updateWorkoutDay(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('planId') planId: string,
    @Args('dayId') dayId: string,
    @Args('input') input: UpdateWorkoutDayInput,
  ) {
    return this.workoutsService.updateDay(this.getTrainerId(context), planId, dayId, input);
  }

  /** Removes a workout day and all its exercises from a plan. */
  @Mutation(() => WorkoutDayType)
  @UseGuards(GqlAuthGuard)
  async deleteWorkoutDay(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('planId') planId: string,
    @Args('dayId') dayId: string,
  ) {
    return this.workoutsService.deleteDay(this.getTrainerId(context), planId, dayId);
  }

  /** Adds an exercise to a workout day. */
  @Mutation(() => ExerciseType)
  @UseGuards(GqlAuthGuard)
  async addExercise(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('planId') planId: string,
    @Args('dayId') dayId: string,
    @Args('input') input: CreateExerciseInput,
  ) {
    return this.workoutsService.addExercise(this.getTrainerId(context), planId, dayId, input);
  }

  /** Updates fields on an existing exercise. */
  @Mutation(() => ExerciseType)
  @UseGuards(GqlAuthGuard)
  async updateExercise(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('planId') planId: string,
    @Args('dayId') dayId: string,
    @Args('exerciseId') exerciseId: string,
    @Args('input') input: UpdateExerciseInput,
  ) {
    return this.workoutsService.updateExercise(this.getTrainerId(context), planId, dayId, exerciseId, input);
  }

  /** Permanently deletes an exercise from a workout day. */
  @Mutation(() => ExerciseType)
  @UseGuards(GqlAuthGuard)
  async deleteExercise(
    @Context() context: { req: { user?: { sub: string } } },
    @Args('planId') planId: string,
    @Args('dayId') dayId: string,
    @Args('exerciseId') exerciseId: string,
  ) {
    return this.workoutsService.deleteExercise(this.getTrainerId(context), planId, dayId, exerciseId);
  }

  /**
   * Extracts the trainer's user ID from the JWT context.
   * @throws {UnauthorizedException} if the JWT subject is missing.
   */
  private getTrainerId(context: { req: { user?: { sub: string } } }) {
    const trainerId = context.req.user?.sub;
    if (!trainerId) {
      throw new UnauthorizedException('Missing trainer identity');
    }
    return trainerId;
  }
}
