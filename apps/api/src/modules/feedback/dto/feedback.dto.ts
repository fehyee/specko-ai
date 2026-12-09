import { Type } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateFeedbackDto {
  @IsIn(['ANSWER_REPORT', 'FEATURE', 'ESCALATION'])
  kind!: 'ANSWER_REPORT' | 'FEATURE' | 'ESCALATION';

  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsObject()
  context?: Record<string, unknown>;
}

export class AdminFeedbackQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  kind?: string;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  take?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;
}

export class PatchFeedbackDto {
  @IsIn(['OPEN', 'REVIEWED', 'CLOSED'])
  status!: 'OPEN' | 'REVIEWED' | 'CLOSED';
}
