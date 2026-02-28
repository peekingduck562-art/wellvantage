import { Field, ObjectType, Int } from '@nestjs/graphql';
import { GraphQLISODateTime } from '@nestjs/graphql';
import { ExerciseType } from './exercise.type';

/** GraphQL output type for a `WorkoutDay` with its nested exercises. */
@ObjectType()
export class WorkoutDayType {
  @Field(() => String)
  id: string;

  @Field(() => String)
  workoutPlanId: string;

  @Field(() => String)
  name: string;

  @Field(() => Int)
  dayOrder: number;

  @Field(() => String, { nullable: true })
  muscleGroup?: string | null;

  @Field(() => String, { nullable: true })
  notes?: string | null;

  @Field(() => [ExerciseType], { nullable: 'itemsAndList' })
  exercises?: ExerciseType[];

  @Field(() => GraphQLISODateTime)
  createdAt: Date;

  @Field(() => GraphQLISODateTime)
  updatedAt: Date;
}
