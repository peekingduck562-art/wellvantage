import { Field, ObjectType, Int } from '@nestjs/graphql';
import { GraphQLISODateTime } from '@nestjs/graphql';

/** GraphQL output type for an `Exercise` within a workout day. */
@ObjectType()
export class ExerciseType {
  @Field(() => String)
  id: string;

  @Field(() => String)
  workoutDayId: string;

  @Field(() => String)
  name: string;

  @Field(() => Int, { nullable: true })
  sets?: number | null;

  @Field(() => String, { nullable: true })
  reps?: string | null;

  @Field(() => Int, { nullable: true })
  durationSeconds?: number | null;

  @Field(() => Int)
  exerciseOrder: number;

  @Field(() => String, { nullable: true })
  notes?: string | null;

  @Field(() => GraphQLISODateTime)
  createdAt: Date;

  @Field(() => GraphQLISODateTime)
  updatedAt: Date;
}
