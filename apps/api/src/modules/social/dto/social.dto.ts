import { ArrayMaxSize, IsArray, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SocialHeatDto {
  @ApiProperty({ example: ['bitcoin', 'ETH', 'PEPE'], type: [String] })
  @IsArray()
  @ArrayMaxSize(16)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  topics!: string[];
}
