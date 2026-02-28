import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateWorkoutPlanInput, UpdateWorkoutPlanInput } from '../graphql/inputs/workout-plan.input';
import { CreateWorkoutDayInput, UpdateWorkoutDayInput } from '../graphql/inputs/workout-day.input';
import { CreateExerciseInput, UpdateExerciseInput } from '../graphql/inputs/exercise.input';

/**
 * Service implementing workout plan business logic.
 * All mutations enforce plan ownership before persisting changes.
 */
@Injectable()
export class WorkoutsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Reusable Prisma include shape for WorkoutPlan queries.
   * Eagerly loads days (ordered by `dayOrder`) and their exercises (ordered by `exerciseOrder`).
   */
  private readonly PLAN_INCLUDE = {
    days: {
      orderBy: { dayOrder: 'asc' as const },
      include: { exercises: { orderBy: { exerciseOrder: 'asc' as const } } },
    },
  };

  /**
   * Reusable Prisma include shape for WorkoutDay queries.
   * Eagerly loads exercises ordered by `exerciseOrder`.
   */
  private readonly DAY_INCLUDE = {
    exercises: { orderBy: { exerciseOrder: 'asc' as const } },
  };

  /** Creates a new workout plan for the given trainer. */
  async createPlan(trainerId: string, dto: CreateWorkoutPlanInput) {
    return this.prisma.workoutPlan.create({
      data: { trainerId, title: dto.title, notes: dto.notes },
      include: this.PLAN_INCLUDE,
    });
  }

  /** Returns all workout plans belonging to the given trainer, newest first. */
  async listPlans(trainerId: string) {
    return this.prisma.workoutPlan.findMany({
      where: { trainerId },
      orderBy: { createdAt: 'desc' },
      include: this.PLAN_INCLUDE,
    });
  }

  /**
   * Fetches a single workout plan by ID and verifies trainer ownership.
   * @throws {NotFoundException} if the plan does not exist.
   * @throws {ForbiddenException} if the plan belongs to a different trainer.
   */
  async getPlan(planId: string, trainerId: string) {
    const plan = await this.prisma.workoutPlan.findUnique({
      where: { id: planId },
      include: this.PLAN_INCLUDE,
    });

    if (!plan) throw new NotFoundException('Workout plan not found');

    if (plan.trainerId !== trainerId) {
      throw new ForbiddenException('You do not have access to this workout plan');
    }

    return plan;
  }

  /**
   * Verifies that the given trainer owns the specified plan.
   * Used as an ownership gate before day and exercise mutations.
   * @throws {NotFoundException} if the plan does not exist.
   * @throws {ForbiddenException} if the plan belongs to a different trainer.
   */
  private async verifyPlanOwnership(trainerId: string, planId: string) {
    const plan = await this.prisma.workoutPlan.findUnique({
      where: { id: planId },
      select: { trainerId: true },
    });

    if (!plan) {
      throw new NotFoundException('Workout plan not found');
    }

    if (plan.trainerId !== trainerId) {
      throw new ForbiddenException('You do not have access to this workout plan');
    }
  }

  /** Returns the next `dayOrder` value for a new day appended to the given plan. */
  private async getNextDayOrder(planId: string): Promise<number> {
    const result = await this.prisma.workoutDay.aggregate({
      where: { workoutPlanId: planId },
      _max: { dayOrder: true },
    });
    return (result._max.dayOrder ?? 0) + 1;
  }

  /** Returns the next `exerciseOrder` value for a new exercise appended to the given day. */
  private async getNextExerciseOrder(dayId: string): Promise<number> {
    const result = await this.prisma.exercise.aggregate({
      where: { workoutDayId: dayId },
      _max: { exerciseOrder: true },
    });
    return (result._max.exerciseOrder ?? 0) + 1;
  }

  /** Updates the `title` or `notes` of an existing workout plan. */
  async updatePlan(trainerId: string, planId: string, dto: UpdateWorkoutPlanInput) {
    await this.verifyPlanOwnership(trainerId, planId);
    return this.prisma.workoutPlan.update({
      where: { id: planId },
      data: { title: dto.title, notes: dto.notes },
      include: this.PLAN_INCLUDE,
    });
  }

  /** Permanently deletes a workout plan and all cascaded days and exercises. */
  async deletePlan(trainerId: string, planId: string) {
    await this.verifyPlanOwnership(trainerId, planId);
    return this.prisma.workoutPlan.delete({
      where: { id: planId },
      include: this.PLAN_INCLUDE,
    });
  }

  /** Returns all days in the given plan, ordered by `dayOrder` ascending. */
  async listDays(trainerId: string, planId: string) {
    await this.verifyPlanOwnership(trainerId, planId);
    return this.prisma.workoutDay.findMany({
      where: { workoutPlanId: planId },
      orderBy: { dayOrder: 'asc' },
      include: {
        exercises: {
          orderBy: { exerciseOrder: 'asc' },
        },
      },
    });
  }

  /** Adds a new day to a workout plan, auto-assigning the next available `dayOrder`. */
  async addDay(trainerId: string, planId: string, dto: CreateWorkoutDayInput) {
    await this.verifyPlanOwnership(trainerId, planId);
    const dayOrder = await this.getNextDayOrder(planId);
    return this.prisma.workoutDay.create({
      data: {
        workoutPlanId: planId,
        name: `Day ${dayOrder}`,
        dayOrder,
        muscleGroup: dto.muscleGroup,
        notes: dto.notes,
      },
      include: this.DAY_INCLUDE,
    });
  }

  /**
   * Updates a workout day's `name`, `dayOrder`, or `muscleGroup`.
   * Verifies the day belongs to the given plan before updating.
   */
  async updateDay(
    trainerId: string,
    planId: string,
    dayId: string,
    dto: UpdateWorkoutDayInput,
  ) {
    await this.verifyPlanOwnership(trainerId, planId);
    const day = await this.prisma.workoutDay.findFirst({
      where: { id: dayId, workoutPlanId: planId },
    });

    if (!day) throw new NotFoundException('Workout day not found');

    return this.prisma.workoutDay.update({
      where: { id: dayId },
      data: { name: dto.name, dayOrder: dto.dayOrder, muscleGroup: dto.muscleGroup, notes: dto.notes },
      include: this.DAY_INCLUDE,
    });
  }

  /** Removes a workout day (exercises are cascade-deleted by Prisma). */
  async deleteDay(trainerId: string, planId: string, dayId: string) {
    await this.verifyPlanOwnership(trainerId, planId);
    const day = await this.prisma.workoutDay.findFirst({
      where: { id: dayId, workoutPlanId: planId },
    });

    if (!day) throw new NotFoundException('Workout day not found');

    return this.prisma.workoutDay.delete({
      where: { id: dayId },
      include: this.DAY_INCLUDE,
    });
  }

  /**
   * Adds an exercise to a workout day.
   * Auto-assigns `exerciseOrder` as the next available position when not provided.
   */
  async addExercise(
    trainerId: string,
    planId: string,
    dayId: string,
    dto: CreateExerciseInput,
  ) {
    await this.verifyPlanOwnership(trainerId, planId);
    const day = await this.prisma.workoutDay.findFirst({
      where: { id: dayId, workoutPlanId: planId },
    });

    if (!day) {
      throw new NotFoundException('Workout day not found');
    }

    const exerciseOrder =
      dto.exerciseOrder ?? (await this.getNextExerciseOrder(dayId));
    return this.prisma.exercise.create({
      data: {
        workoutDayId: dayId,
        name: dto.name,
        exerciseOrder,
        sets: dto.sets,
        reps: dto.reps,
        durationSeconds: dto.durationSeconds,
        notes: dto.notes,
      },
    });
  }

  /** Updates fields on an existing exercise. */
  async updateExercise(
    trainerId: string,
    planId: string,
    dayId: string,
    exerciseId: string,
    dto: UpdateExerciseInput,
  ) {
    await this.verifyPlanOwnership(trainerId, planId);
    const exercise = await this.prisma.exercise.findFirst({
      where: { id: exerciseId, workoutDayId: dayId },
    });

    if (!exercise) {
      throw new NotFoundException('Exercise not found');
    }

    return this.prisma.exercise.update({
      where: { id: exerciseId },
      data: {
        name: dto.name,
        exerciseOrder: dto.exerciseOrder,
        sets: dto.sets,
        reps: dto.reps,
        durationSeconds: dto.durationSeconds,
        notes: dto.notes,
      },
    });
  }

  /** Permanently deletes an exercise from a workout day. */
  async deleteExercise(
    trainerId: string,
    planId: string,
    dayId: string,
    exerciseId: string,
  ) {
    await this.verifyPlanOwnership(trainerId, planId);
    const exercise = await this.prisma.exercise.findFirst({
      where: { id: exerciseId, workoutDayId: dayId },
    });

    if (!exercise) {
      throw new NotFoundException('Exercise not found');
    }

    return this.prisma.exercise.delete({
      where: { id: exerciseId },
    });
  }
}
