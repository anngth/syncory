import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { MetricsService } from './metrics.service';

/**
 * Interceptor to automatically track HTTP request metrics
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metricsService: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    const { method, url, headers } = request;
    const startTime = Date.now();

    // Get request size
    const requestSize = headers['content-length'] ? parseInt(headers['content-length'], 10) : 0;

    return next.handle().pipe(
      tap({
        next: (body) => {
          const duration = Date.now() - startTime;
          const responseSize = body ? JSON.stringify(body).length : 0;

          this.metricsService.trackHttpRequest(
            method,
            this.sanitizePath(url),
            response.statusCode,
            duration,
            requestSize,
            responseSize,
          );
        },
        error: (error) => {
          const duration = Date.now() - startTime;

          this.metricsService.trackHttpRequest(
            method,
            this.sanitizePath(url),
            error.status || 500,
            duration,
            requestSize,
          );
        },
      }),
    );
  }

  /**
   * Sanitize path to remove dynamic segments
   * /api/users/123 -> /api/users/:id
   */
  private sanitizePath(path: string): string {
    return path
      .replace(/\/[0-9a-f]{24}/gi, '/:id') // MongoDB ObjectIds
      .replace(/\/\d+/g, '/:id') // Numeric IDs
      .replace(/\?.*/, ''); // Remove query params
  }
}
