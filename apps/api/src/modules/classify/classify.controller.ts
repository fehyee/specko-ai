import { Body, Controller, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ClassifyService } from './classify.service';
import type { TargetClassification } from './classify.types';
import { ClassifyTargetDto } from './dto/classify.dto';

/** Public payload — never expose provider names to clients. */
function toPublicClassification(data: TargetClassification) {
  const { reasons: _reasons, preview, candidates, ...rest } = data;
  return {
    ...rest,
    candidates: candidates.map(({ source: _source, ...candidate }) => candidate),
    preview: preview
      ? {
          ...preview,
          sources: [],
        }
      : undefined,
  };
}

@ApiTags('classify')
@Controller('classify')
export class ClassifyController {
  constructor(private readonly classifyService: ClassifyService) {}

  @Post()
  @ApiOperation({
    summary: 'Classify a pasted address or question (chain family, wallet vs token/contract)',
  })
  @ApiOkResponse({ description: 'Classification result' })
  async classify(@Body() dto: ClassifyTargetDto) {
    const data = await this.classifyService.classify(dto.query);
    return { success: true, data: toPublicClassification(data) };
  }
}
