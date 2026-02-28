import { Field, ObjectType } from '@nestjs/graphql';
import { GraphQLISODateTime } from '@nestjs/graphql';
import { WorkoutDayType } from './workout-day.type';

/** GraphQL output type for a `WorkoutPlan` with its nested days and exercises. */
@ObjectType()
export class WorkoutPlanType {
  @Field(() => String)
  id: string;

  @Field(() => String)
  trainerId: string;

  @Field(() => String)
  title: string;

  @Field(() => String, { nullable: true })
  notes?: string | null;

  @Field(() => [WorkoutDayType], { nullable: 'itemsAndList' })
  days?: WorkoutDayType[];

  @Field(() => GraphQLISODateTime)
  createdAt: Date;

  @Field(() => GraphQLISODateTime)
  updatedAt: Date;
}
