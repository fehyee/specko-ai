import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { JoinWaitlistDto } from './dto/waitlist.dto';
import { WaitlistService } from './waitlist.service';

@ApiTags('waitlist')
@Controller('waitlist')
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Join the public waitlist' })
  async join(@Body() dto: JoinWaitlistDto) {
    const data = await this.waitlist.join(dto);
    return { success: true, data };
  }
}
