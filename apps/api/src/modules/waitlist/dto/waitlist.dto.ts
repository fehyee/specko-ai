import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class JoinWaitlistDto {
  @ApiProperty({ example: 'analyst@desk.com' })
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ example: 'landing' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  source?: string;
}
