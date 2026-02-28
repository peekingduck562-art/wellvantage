import { Field, InputType, Int } from '@nestjs/graphql';
import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** Input for adding an exercise to a workout day. */
@InputType()
export class CreateExerciseInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @Field(() => String)
  name: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  @Field(() => Int, { nullable: true })
  exerciseOrder?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  @Field(() => Int, { nullable: true })
  sets?: number;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  reps?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  @Field(() => Int, { nullable: true })
  durationSeconds?: number;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Input for updating an existing exercise. All fields are optional. */
@InputType()
export class UpdateExerciseInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @IsOptional()
  @Field(() => String, { nullable: true })
  name?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  @Field(() => Int, { nullable: true })
  exerciseOrder?: number;

  @IsInt()
  @Min(1)
  @IsOptional()
  @Field(() => Int, { nullable: true })
  sets?: number;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  reps?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  @Field(() => Int, { nullable: true })
  durationSeconds?: number;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  notes?: string;
}
