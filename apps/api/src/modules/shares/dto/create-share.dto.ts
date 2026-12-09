import { IsIn, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateShareDto {
  @ApiProperty()
  @IsUUID()
  messageId!: string;

  @ApiProperty({ enum: ['ask', 'investigate'] })
  @IsIn(['ask', 'investigate'])
  source!: 'ask' | 'investigate';
}
