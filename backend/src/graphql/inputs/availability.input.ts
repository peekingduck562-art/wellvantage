import { Field, InputType } from '@nestjs/graphql';
import { GraphQLISODateTime } from '@nestjs/graphql';
import { SlotStatus } from '@prisma/client';
import { IsBoolean, IsDate, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

/** Filter input for listing availability slots. `trainerId` is always injected from the caller's JWT — not exposed here. */
@InputType()
export class AvailabilitySlotsFilterInput {
  /** Optional: filter by a specific trainer ID. If omitted, the authenticated trainer's ID is used. */
  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  trainerId?: string;

  @IsEnum(SlotStatus)
  @IsOptional()
  @Field(() => SlotStatus, { nullable: true })
  status?: SlotStatus;

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  @Field(() => GraphQLISODateTime, { nullable: true })
  from?: Date;

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  @Field(() => GraphQLISODateTime, { nullable: true })
  to?: Date;

  /**
   * Calendar day query — returns one-off slots starting on this day
   * AND recurring slots whose RRULE produces an occurrence on this day.
   * Takes precedence over from/to when provided.
   * Pass any time within the target day (e.g. midnight UTC).
   */
  @IsOptional()
  @IsDate()
  @Type(() => Date)
  @Field(() => GraphQLISODateTime, { nullable: true })
  date?: Date;
}

/** Input for creating a new availability slot. `trainerId` is injected from the caller's JWT. */
@InputType()
export class CreateAvailabilitySlotInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @Field(() => String)
  title: string;

  @IsDate()
  @IsNotEmpty()
  @Type(() => Date)
  @Field(() => GraphQLISODateTime)
  startTime: Date;

  @IsDate()
  @IsNotEmpty()
  @Type(() => Date)
  @Field(() => GraphQLISODateTime)
  endTime: Date;

  @IsString()
  @IsNotEmpty()
  @Field(() => String)
  timezone: string;

  @IsBoolean()
  @IsOptional()
  @Field(() => Boolean, { nullable: true })
  isRecurring?: boolean;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  recurrenceRule?: string;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Input for updating an existing availability slot. Status transitions use `bookSlot`/`cancelBooking` instead. */
@InputType()
export class UpdateAvailabilitySlotInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @IsOptional()
  @Field(() => String, { nullable: true })
  title?: string;

  @IsDate()
  @IsOptional()
  @Type(() => Date)
  @Field(() => GraphQLISODateTime, { nullable: true })
  startTime?: Date;

  @IsDate()
  @IsOptional()
  @Type(() => Date)
  @Field(() => GraphQLISODateTime, { nullable: true })
  endTime?: Date;

  @IsString()
  @IsNotEmpty()
  @IsOptional()
  @Field(() => String, { nullable: true })
  timezone?: string;

  @IsBoolean()
  @IsOptional()
  @Field(() => Boolean, { nullable: true })
  isRecurring?: boolean;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  recurrenceRule?: string;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  notes?: string;

  @IsEnum(SlotStatus)
  @IsOptional()
  @Field(() => SlotStatus, { nullable: true })
  status?: SlotStatus;
}
