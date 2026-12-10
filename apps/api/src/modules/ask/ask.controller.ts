import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AskService } from './ask.service';
import { CreateAskThreadDto, ProactiveQuestionsDto, SendAskMessageDto } from './dto/ask.dto';
import { ProactiveQuestionsService } from './proactive-questions.service';

@ApiTags('ask')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ask')
export class AskController {
  constructor(
    private readonly askService: AskService,
    private readonly proactiveQuestions: ProactiveQuestionsService,
  ) {}

  @Get('threads')
  @ApiOperation({ summary: 'List Ask Specko chat threads' })
  async list(@CurrentUser() user: AuthUser) {
    const data = await this.askService.listThreads(user.userId);
    return { success: true, data };
  }

  @Post('proactive-questions')
  @ApiOperation({
    summary: 'Suggest 3 proactive follow-up questions from the last Specko reply (AI)',
  })
  async proactiveQuestionsEndpoint(
    @CurrentUser() _user: AuthUser,
    @Body() dto: ProactiveQuestionsDto,
  ) {
    const data = await this.proactiveQuestions.suggest({
      lastUser: dto.lastUser,
      lastAssistant: dto.lastAssistant,
      entity: dto.entity,
      surface: dto.surface,
    });
    return { success: true, data };
  }

  @Post('threads')
  @ApiOperation({ summary: 'Create an Ask Specko chat thread' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateAskThreadDto) {
    const data = await this.askService.createThread(user.userId, dto);
    return { success: true, data };
  }

  @Get('threads/:id')
  @ApiOperation({ summary: 'Get Ask Specko thread with messages' })
  async getById(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.askService.getThread(user.userId, id);
    return { success: true, data };
  }

  @Delete('threads/:id')
  @ApiOperation({ summary: 'Delete Ask Specko thread' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.askService.deleteThread(user.userId, id);
    return { success: true, data };
  }

  @Post('threads/:id/messages')
  @ApiOperation({ summary: 'Send a message (SSE stream: tokens, tools, final message)' })
  async sendMessage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendAskMessageDto,
    @Res() res: Response,
  ) {
    await this.askService.streamMessage(user.userId, id, dto, res);
  }
}
