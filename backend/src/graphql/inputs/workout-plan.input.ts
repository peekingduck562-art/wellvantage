import { Field, InputType } from '@nestjs/graphql';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** Input for creating a new workout plan. */
@InputType()
export class CreateWorkoutPlanInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @Field(() => String)
  title: string;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  notes?: string;
}

/** Input for updating an existing workout plan. All fields are optional. */
@InputType()
export class UpdateWorkoutPlanInput {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @IsOptional()
  @Field(() => String, { nullable: true })
  title?: string;

  @IsString()
  @IsOptional()
  @Field(() => String, { nullable: true })
  notes?: string;
}
