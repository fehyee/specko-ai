import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { GraphService, type GraphExpandMode, type GraphNodeKind } from './graph.service';

type ExpandBody = {
  kind?: GraphNodeKind;
  chain?: string;
  address?: string;
  label?: string;
  modes?: GraphExpandMode[];
  limit?: number;
};

type PathBody = {
  chain?: string;
  from?: string;
  to?: string;
};

type RiskBody = {
  chain?: string;
  addresses?: string[];
};

type WalletMetaBody = {
  chain?: string;
  address?: string;
};

@ApiTags('graph')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('graph')
export class GraphController {
  constructor(private readonly graph: GraphService) {}

  @Post('expand')
  @ApiOperation({ summary: 'Expand a wallet/token into related graph nodes + edges' })
  async expand(@Body() body: ExpandBody) {
    const kind = body.kind === 'token' ? 'token' : 'wallet';
    const chain = (body.chain || 'ethereum').trim();
    const address = (body.address || '').trim();
    if (!address) {
      return { success: false, message: 'address is required' };
    }
    const data = await this.graph.expand({
      kind,
      chain,
      address,
      label: body.label,
      modes: body.modes,
      limit: body.limit,
    });
    return { success: true, data };
  }

  @Post('wallet-meta')
  @ApiOperation({ summary: 'Fetch wallet age / label for a graph node' })
  async walletMeta(@Body() body: WalletMetaBody) {
    const chain = (body.chain || 'ethereum').trim();
    const address = (body.address || '').trim();
    if (!address) {
      return { success: false, message: 'address is required' };
    }
    const data = await this.graph.walletMeta({ chain, address });
    return { success: data.ok, data };
  }

  @Post('path')
  @ApiOperation({ summary: 'Find a relationship path between two addresses' })
  async path(@Body() body: PathBody) {
    const chain = (body.chain || 'ethereum').trim();
    const from = (body.from || '').trim();
    const to = (body.to || '').trim();
    if (!from || !to) {
      return { success: false, message: 'from and to are required' };
    }
    const data = await this.graph.findPath({ chain, from, to });
    return { success: data.ok, data };
  }

  @Post('risk')
  @ApiOperation({ summary: 'Score risk for graph wallet nodes' })
  async risk(@Body() body: RiskBody) {
    const chain = (body.chain || 'ethereum').trim();
    const addresses = Array.isArray(body.addresses) ? body.addresses : [];
    if (!addresses.length) {
      return { success: false, message: 'addresses are required' };
    }
    const data = await this.graph.scoreRisk({ chain, addresses });
    return { success: true, data };
  }
}
