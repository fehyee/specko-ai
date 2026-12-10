import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ConvictionsService } from '../convictions/convictions.service';
import {
  ClaimTelegramDestinationDto,
  PatchTelegramDestinationDto,
  PatchTelegramSettingsDto,
  TelegramMiniAppSessionDto,
} from './dto/telegram.dto';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramService } from './telegram.service';
import type { TelegramUpdate } from './telegram.types';

@ApiTags('telegram')
@Controller('telegram')
export class TelegramController {
  constructor(
    private readonly telegram: TelegramService,
    private readonly bot: TelegramBotService,
    private readonly convictions: ConvictionsService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Telegram Bot API webhook' })
  async webhook(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() update: TelegramUpdate,
  ) {
    if (!this.bot.assertWebhookSecret(secret)) {
      throw new UnauthorizedException('Invalid webhook secret');
    }
    await this.bot.handleUpdate(update);
    return { ok: true };
  }

  @Post('miniapp/session')
  @ApiOperation({ summary: 'Exchange Telegram Mini App initData for a Specko session' })
  async miniAppSession(@Body() dto: TelegramMiniAppSessionDto) {
    const data = await this.telegram.openMiniAppSession(dto.initData);
    return { success: true, data };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Telegram bot link status, settings, destinations' })
  async me(@CurrentUser() user: AuthUser) {
    const data = await this.telegram.getMe(user.userId);
    return { success: true, data };
  }

  @Post('link')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a one-time Telegram connect deep link' })
  async link(@CurrentUser() user: AuthUser) {
    const data = await this.telegram.createLinkUrl(user.userId);
    return { success: true, data };
  }

  @Delete('link')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Disconnect Telegram from this Specko account' })
  async unlink(@CurrentUser() user: AuthUser) {
    await this.telegram.unlink(user.userId);
    return { success: true, data: { linked: false } };
  }

  @Patch('settings')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update Specko Telegram bot settings' })
  async patchSettings(@CurrentUser() user: AuthUser, @Body() dto: PatchTelegramSettingsDto) {
    const data = await this.telegram.patchSettings(user.userId, dto);
    return { success: true, data };
  }

  @Get('fills')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Callable Specko Trade fills for the bot / Mini App' })
  async fills(@CurrentUser() user: AuthUser) {
    const data = await this.convictions.listCallableFills(user.userId);
    return { success: true, data };
  }

  @Post('broadcast/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Post an existing Conviction card into linked Telegram chats' })
  async broadcast(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const data = await this.telegram.broadcastMine(user.userId, id);
    return { success: true, data };
  }

  @Post('destinations')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Attach a channel or group the bot is already in' })
  async claimDestination(@CurrentUser() user: AuthUser, @Body() dto: ClaimTelegramDestinationDto) {
    const data = await this.telegram.claimDestination(user.userId, dto.chat);
    return { success: true, data };
  }

  @Patch('destinations/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Enable or disable a Telegram destination' })
  async patchDestination(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PatchTelegramDestinationDto,
  ) {
    const data = await this.telegram.setDestinationEnabled(user.userId, id, dto.enabled === true);
    return { success: true, data };
  }

  @Delete('destinations/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove a Telegram destination' })
  async deleteDestination(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.telegram.deleteDestination(user.userId, id);
    return { success: true, data: { removed: true } };
  }
}
