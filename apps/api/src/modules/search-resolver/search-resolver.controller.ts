import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { ResolveQueryDto } from './dto/resolve.dto';
import { SearchResolverService } from './search-resolver.service';

@ApiTags('resolve')
@Controller('resolve')
export class SearchResolverController {
  constructor(private readonly searchResolver: SearchResolverService) {}

  @Post()
  @ApiOperation({ summary: 'Resolve a query into a concrete blockchain entity' })
  async resolve(@Body() dto: ResolveQueryDto) {
    const data = await this.searchResolver.resolve({
      query: dto.query,
      selectedAddress: dto.selectedAddress,
      selectedChain: dto.selectedChain,
      selectedType: dto.selectedType,
    });
    return { success: true, data };
  }
}
