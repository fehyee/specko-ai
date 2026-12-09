import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SpeakDto } from './dto/speak.dto';
import { VoiceService } from './voice.service';

type AudioUpload = {
  buffer: Buffer;
  mimetype?: string;
  originalname?: string;
  size: number;
};

@ApiTags('voice')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('voice')
export class VoiceController {
  constructor(private readonly voice: VoiceService) {}

  @Get('status')
  @ApiOperation({ summary: 'Whether voice (STT/TTS) is available' })
  status() {
    return {
      success: true,
      data: {
        configured: this.voice.isConfigured(),
        autoSendDefault: true,
        autoSpeakDefault: true,
      },
    };
  }

  @Post('transcribe')
  @ApiOperation({ summary: 'Speech-to-text' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['audio'],
      properties: {
        audio: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('audio', {
      storage: memoryStorage(),
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async transcribe(@UploadedFile() file?: AudioUpload) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('audio file is required');
    }
    const data = await this.voice.transcribe({
      buffer: file.buffer,
      mimeType: file.mimetype,
      filename: file.originalname,
    });
    return { success: true, data };
  }

  @Post('speak')
  @ApiOperation({ summary: 'Text-to-speech (returns audio/mpeg)' })
  @Header('Content-Type', 'audio/mpeg')
  @Header('Cache-Control', 'no-store')
  async speak(@Body() dto: SpeakDto): Promise<StreamableFile> {
    const { audio } = await this.voice.speak(dto.text);
    return new StreamableFile(audio);
  }
}
