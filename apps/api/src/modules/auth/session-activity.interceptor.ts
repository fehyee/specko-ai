import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';

import { SessionPolicyService } from './session-policy.service';

@Injectable()
export class SessionActivityInterceptor implements NestInterceptor {
  constructor(private readonly sessions: SessionPolicyService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() === 'http') {
      const req = context.switchToHttp().getRequest<{ user?: { userId?: string } }>();
      const userId = req.user?.userId;
      if (userId) this.sessions.touchActivity(userId);
    }
    return next.handle();
  }
}
