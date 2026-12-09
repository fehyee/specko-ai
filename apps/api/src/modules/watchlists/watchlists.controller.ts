import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  AddWatchlistItemDto,
  CreateWatchlistDto,
  ToggleWatchlistItemDto,
} from './dto/watchlist.dto';
import { WatchlistsService } from './watchlists.service';

@ApiTags('watchlists')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('watchlists')
export class WatchlistsController {
  constructor(private readonly watchlistsService: WatchlistsService) {}

  @Get()
  @ApiOperation({ summary: 'List watchlists for the current user' })
  async list(@CurrentUser() user: AuthUser) {
    const data = await this.watchlistsService.list(user.userId);
    return { success: true, data };
  }

  @Get('items')
  @ApiOperation({ summary: 'List all watchlist items across lists' })
  async listItems(@CurrentUser() user: AuthUser) {
    const data = await this.watchlistsService.listAllItems(user.userId);
    return { success: true, data };
  }

  @Get('count')
  @ApiOperation({ summary: 'Count all watchlist items for the current user' })
  async count(@CurrentUser() user: AuthUser) {
    const count = await this.watchlistsService.countItems(user.userId);
    return { success: true, data: { count } };
  }

  @Get('status')
  @ApiOperation({ summary: 'Check if an entity is watchlisted' })
  async status(
    @CurrentUser() user: AuthUser,
    @Query('kind') kind: string,
    @Query('address') address?: string,
    @Query('title') title?: string,
  ) {
    const data = await this.watchlistsService.isWatchlisted(
      user.userId,
      kind || 'unknown',
      address,
      title,
    );
    return { success: true, data };
  }

  @Post()
  @ApiOperation({ summary: 'Create a named watchlist' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateWatchlistDto) {
    const data = await this.watchlistsService.create(user.userId, dto);
    return { success: true, data };
  }

  @Post('toggle')
  @ApiOperation({ summary: 'Toggle an item on the default (or given) watchlist' })
  async toggle(@CurrentUser() user: AuthUser, @Body() dto: ToggleWatchlistItemDto) {
    const data = await this.watchlistsService.toggle(user.userId, dto);
    return { success: true, data };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a watchlist with all items' })
  async getById(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.watchlistsService.getById(user.userId, id);
    return { success: true, data };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a watchlist (not the default)' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.watchlistsService.remove(user.userId, id);
    return { success: true, data };
  }

  @Post(':id/items')
  @ApiOperation({ summary: 'Add an item to a watchlist' })
  async addItem(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddWatchlistItemDto,
  ) {
    const data = await this.watchlistsService.addItem(user.userId, id, dto);
    return { success: true, data };
  }

  @Delete(':id/items/:itemId')
  @ApiOperation({ summary: 'Remove an item from a watchlist' })
  async removeItem(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    const data = await this.watchlistsService.removeItem(user.userId, id, itemId);
    return { success: true, data };
  }
}
