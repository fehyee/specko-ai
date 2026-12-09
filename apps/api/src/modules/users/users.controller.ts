import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { UpdateUsernameDto } from '../auth/dto/auth.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  async getMe(@CurrentUser() user: AuthUser) {
    const data = await this.usersService.getProfile(user.userId);
    return { success: true, data };
  }

  @Patch('me/username')
  @ApiOperation({ summary: 'Set or update username' })
  async updateUsername(@CurrentUser() user: AuthUser, @Body() dto: UpdateUsernameDto) {
    const data = await this.usersService.updateUsername(user.userId, dto.username);
    return { success: true, data };
  }
}
