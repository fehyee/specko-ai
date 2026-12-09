import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ClassifyTargetDto {
  @ApiProperty({ example: '0xdAC17F958D2ee523a2206206994597C13D831ec7' })
  @IsString()
  @MinLength(1)
  query!: string;
}
