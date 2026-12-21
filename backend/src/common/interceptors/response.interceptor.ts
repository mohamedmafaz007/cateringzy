import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, unknown> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const urlPath = (request.url || '').split('?')[0];
    if (
      urlPath.endsWith('/api/v1/health') ||
      urlPath === '/health' ||
      urlPath.startsWith('/webhook/whatsapp') ||
      urlPath.startsWith('/privacy-policy') ||
      urlPath.includes('/admin/exports/')
    ) {
      return next.handle();
    }

    return next.handle().pipe(
      map((data) => ({
        success: true,
        data,
        timestamp: new Date().toISOString(),
      })),
    );
  }
}
