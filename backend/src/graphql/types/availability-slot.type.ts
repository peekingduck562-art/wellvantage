import { Field, ObjectType } from '@nestjs/graphql';
import { GraphQLISODateTime } from '@nestjs/graphql';
import { SlotStatus } from '@prisma/client';

/** GraphQL output type for an `AvailabilitySlot`. */
@ObjectType()
export class AvailabilitySlotType {
  @Field(() => String)
  id: string;

  @Field(() => String)
  trainerId: string;

  @Field(() => String, { nullable: true })
  clientId?: string | null;

  @Field(() => String)
  title: string;

  @Field(() => GraphQLISODateTime)
  startTime: Date;

  @Field(() => GraphQLISODateTime)
  endTime: Date;

  @Field(() => String)
  timezone: string;

  @Field(() => SlotStatus)
  status: SlotStatus;

  @Field(() => Boolean)
  isRecurring: boolean;

  @Field(() => String, { nullable: true })
  recurrenceRule?: string | null;

  @Field(() => String, { nullable: true })
  notes?: string | null;

  @Field(() => GraphQLISODateTime)
  createdAt: Date;

  @Field(() => GraphQLISODateTime)
  updatedAt: Date;
}
