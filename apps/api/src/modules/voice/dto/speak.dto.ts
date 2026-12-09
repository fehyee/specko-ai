import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class SpeakDto {
  @ApiProperty({ description: 'Assistant reply (or other text) to speak aloud' })
  @IsString()
  @MinLength(1)
  @MaxLength(20_000)
  text!: string;
}
