import { Field, InputType, Int } from '@nestjs/graphql';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

/** Input for adding a new day to a workout plan. */
@InputType()
export class CreateWorkoutDayInput {
  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  muscleGroup?: string;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Input for updating an existing workout day. All fields are optional. */
@InputType()
export class UpdateWorkoutDayInput {
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  @Field(() => String, { nullable: true })
  name?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  @Field(() => Int, { nullable: true })
  dayOrder?: number;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  muscleGroup?: string;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  notes?: string;
}
