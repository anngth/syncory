import { Injectable, OnModuleInit } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { register, Counter, Histogram, Gauge } from 'prom-client';

/**
 * Metrics Service for Prometheus monitoring
 * Tracks all important application metrics
 */
@Injectable()
export class MetricsService implements OnModuleInit {
  private readonly logger = new Logger(MetricsService.name);

  // HTTP Metrics
  public readonly httpRequestsTotal: Counter;
  public readonly httpRequestDuration: Histogram;
  public readonly httpRequestSize: Histogram;
  public readonly httpResponseSize: Histogram;

  // WebSocket Metrics
  public readonly wsConnectionsTotal: Counter;
  public readonly wsConnectionsActive: Gauge;
  public readonly wsMessagesSent: Counter;
  public readonly wsMessagesReceived: Counter;
  public readonly wsMessageLatency: Histogram;
  public readonly wsRateLimitViolations: Counter;

  // Database Metrics
  public readonly dbQueryDuration: Histogram;
  public readonly dbQueryErrors: Counter;
  public readonly dbConnectionsActive: Gauge;

  // Cache Metrics
  public readonly cacheHits: Counter;
  public readonly cacheMisses: Counter;
  public readonly cacheOperationDuration: Histogram;

  // Authentication Metrics
  public readonly authAttemptsTotal: Counter;
  public readonly authFailuresTotal: Counter;
  public readonly authTokensIssued: Counter;
  public readonly authTokensExpired: Counter;

  // Business Metrics
  public readonly messagesCreated: Counter;
  public readonly channelsCreated: Counter;
  public readonly usersRegistered: Counter;
  public readonly filesUploaded: Counter;
  public readonly reactionsAdded: Counter;

  // Security Metrics
  public readonly securityViolations: Counter;
  public readonly rateLimitViolations: Counter;
  public readonly invalidTokenAttempts: Counter;
  public readonly nosqlInjectionAttempts: Counter;

  // Performance Metrics
  public readonly memoryUsage: Gauge;
  public readonly cpuUsage: Gauge;
  public readonly eventLoopLag: Histogram;

  constructor() {
    // Initialize HTTP Metrics
    this.httpRequestsTotal = new Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'path', 'status'],
    });

    this.httpRequestDuration = new Histogram({
      name: 'http_request_duration_ms',
      help: 'HTTP request duration in milliseconds',
      labelNames: ['method', 'path', 'status'],
      buckets: [10, 50, 100, 200, 500, 1000, 2000, 5000],
    });

    this.httpRequestSize = new Histogram({
      name: 'http_request_size_bytes',
      help: 'HTTP request size in bytes',
      buckets: [100, 1000, 10000, 100000, 1000000],
    });

    this.httpResponseSize = new Histogram({
      name: 'http_response_size_bytes',
      help: 'HTTP response size in bytes',
      buckets: [100, 1000, 10000, 100000, 1000000],
    });

    // Initialize WebSocket Metrics
    this.wsConnectionsTotal = new Counter({
      name: 'ws_connections_total',
      help: 'Total number of WebSocket connections',
      labelNames: ['namespace'],
    });

    this.wsConnectionsActive = new Gauge({
      name: 'ws_connections_active',
      help: 'Current number of active WebSocket connections',
      labelNames: ['namespace'],
    });

    this.wsMessagesSent = new Counter({
      name: 'ws_messages_sent_total',
      help: 'Total number of WebSocket messages sent',
      labelNames: ['event', 'namespace'],
    });

    this.wsMessagesReceived = new Counter({
      name: 'ws_messages_received_total',
      help: 'Total number of WebSocket messages received',
      labelNames: ['event', 'namespace'],
    });

    this.wsMessageLatency = new Histogram({
      name: 'ws_message_latency_ms',
      help: 'WebSocket message processing latency in milliseconds',
      labelNames: ['event', 'namespace'],
      buckets: [5, 10, 25, 50, 100, 250, 500, 1000],
    });

    this.wsRateLimitViolations = new Counter({
      name: 'ws_rate_limit_violations_total',
      help: 'Total number of WebSocket rate limit violations',
      labelNames: ['namespace', 'userId'],
    });

    // Initialize Database Metrics
    this.dbQueryDuration = new Histogram({
      name: 'db_query_duration_ms',
      help: 'Database query duration in milliseconds',
      labelNames: ['operation', 'collection'],
      buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2000],
    });

    this.dbQueryErrors = new Counter({
      name: 'db_query_errors_total',
      help: 'Total number of database query errors',
      labelNames: ['operation', 'collection', 'error'],
    });

    this.dbConnectionsActive = new Gauge({
      name: 'db_connections_active',
      help: 'Current number of active database connections',
    });

    // Initialize Cache Metrics
    this.cacheHits = new Counter({
      name: 'cache_hits_total',
      help: 'Total number of cache hits',
      labelNames: ['key_pattern'],
    });

    this.cacheMisses = new Counter({
      name: 'cache_misses_total',
      help: 'Total number of cache misses',
      labelNames: ['key_pattern'],
    });

    this.cacheOperationDuration = new Histogram({
      name: 'cache_operation_duration_ms',
      help: 'Cache operation duration in milliseconds',
      labelNames: ['operation'],
      buckets: [1, 5, 10, 25, 50, 100],
    });

    // Initialize Authentication Metrics
    this.authAttemptsTotal = new Counter({
      name: 'auth_attempts_total',
      help: 'Total number of authentication attempts',
      labelNames: ['method'],
    });

    this.authFailuresTotal = new Counter({
      name: 'auth_failures_total',
      help: 'Total number of authentication failures',
      labelNames: ['method', 'reason'],
    });

    this.authTokensIssued = new Counter({
      name: 'auth_tokens_issued_total',
      help: 'Total number of authentication tokens issued',
      labelNames: ['type'],
    });

    this.authTokensExpired = new Counter({
      name: 'auth_tokens_expired_total',
      help: 'Total number of expired tokens detected',
      labelNames: ['type'],
    });

    // Initialize Business Metrics
    this.messagesCreated = new Counter({
      name: 'messages_created_total',
      help: 'Total number of messages created',
      labelNames: ['channelId'],
    });

    this.channelsCreated = new Counter({
      name: 'channels_created_total',
      help: 'Total number of channels created',
      labelNames: ['type'],
    });

    this.usersRegistered = new Counter({
      name: 'users_registered_total',
      help: 'Total number of users registered',
    });

    this.filesUploaded = new Counter({
      name: 'files_uploaded_total',
      help: 'Total number of files uploaded',
      labelNames: ['fileType'],
    });

    this.reactionsAdded = new Counter({
      name: 'reactions_added_total',
      help: 'Total number of reactions added',
      labelNames: ['emoji'],
    });

    // Initialize Security Metrics
    this.securityViolations = new Counter({
      name: 'security_violations_total',
      help: 'Total number of security violations detected',
      labelNames: ['type', 'endpoint'],
    });

    this.rateLimitViolations = new Counter({
      name: 'rate_limit_violations_total',
      help: 'Total number of rate limit violations',
      labelNames: ['endpoint'],
    });

    this.invalidTokenAttempts = new Counter({
      name: 'invalid_token_attempts_total',
      help: 'Total number of invalid token attempts',
      labelNames: ['reason'],
    });

    this.nosqlInjectionAttempts = new Counter({
      name: 'nosql_injection_attempts_total',
      help: 'Total number of detected NoSQL injection attempts',
      labelNames: ['endpoint'],
    });

    // Initialize Performance Metrics
    this.memoryUsage = new Gauge({
      name: 'process_memory_usage_bytes',
      help: 'Process memory usage in bytes',
      labelNames: ['type'],
    });

    this.cpuUsage = new Gauge({
      name: 'process_cpu_usage_percent',
      help: 'Process CPU usage percentage',
    });

    this.eventLoopLag = new Histogram({
      name: 'nodejs_eventloop_lag_ms',
      help: 'Event loop lag in milliseconds',
      buckets: [1, 5, 10, 25, 50, 100, 500],
    });
  }

  onModuleInit() {
    // Start collecting system metrics
    this.collectSystemMetrics();
    this.logger.log('Metrics service initialized');
  }

  /**
   * Get all metrics in Prometheus format
   */
  async getMetrics(): Promise<string> {
    return register.metrics();
  }

  /**
   * Get metrics as JSON (for custom dashboards)
   */
  async getMetricsJSON(): Promise<any> {
    const metrics = await register.getMetricsAsJSON();
    return metrics;
  }

  /**
   * Collect system-level metrics periodically
   */
  private collectSystemMetrics() {
    setInterval(() => {
      const memUsage = process.memoryUsage();

      this.memoryUsage.set({ type: 'heapUsed' }, memUsage.heapUsed);
      this.memoryUsage.set({ type: 'heapTotal' }, memUsage.heapTotal);
      this.memoryUsage.set({ type: 'external' }, memUsage.external);
      this.memoryUsage.set({ type: 'rss' }, memUsage.rss);

      const cpuUsage = process.cpuUsage();
      const cpuPercent = (cpuUsage.user + cpuUsage.system) / 1000000; // Convert to percentage
      this.cpuUsage.set(cpuPercent);
    }, 10000); // Every 10 seconds
  }

  /**
   * Helper method to track HTTP request
   */
  trackHttpRequest(
    method: string,
    path: string,
    status: number,
    duration: number,
    requestSize?: number,
    responseSize?: number,
  ) {
    this.httpRequestsTotal.inc({ method, path, status });
    this.httpRequestDuration.observe({ method, path, status }, duration);

    if (requestSize) {
      this.httpRequestSize.observe(requestSize);
    }

    if (responseSize) {
      this.httpResponseSize.observe(responseSize);
    }
  }

  /**
   * Helper method to track WebSocket connection
   */
  trackWsConnection(namespace: string, isConnecting: boolean) {
    this.wsConnectionsTotal.inc({ namespace });

    if (isConnecting) {
      this.wsConnectionsActive.inc({ namespace });
    } else {
      this.wsConnectionsActive.dec({ namespace });
    }
  }

  /**
   * Helper method to track WebSocket message
   */
  trackWsMessage(
    event: string,
    namespace: string,
    direction: 'sent' | 'received',
    latency?: number,
  ) {
    if (direction === 'sent') {
      this.wsMessagesSent.inc({ event, namespace });
    } else {
      this.wsMessagesReceived.inc({ event, namespace });
    }

    if (latency) {
      this.wsMessageLatency.observe({ event, namespace }, latency);
    }
  }

  /**
   * Helper method to track cache operation
   */
  trackCacheOperation(
    operation: 'get' | 'set' | 'delete',
    keyPattern: string,
    hit: boolean,
    duration: number,
  ) {
    if (operation === 'get') {
      if (hit) {
        this.cacheHits.inc({ key_pattern: keyPattern });
      } else {
        this.cacheMisses.inc({ key_pattern: keyPattern });
      }
    }

    this.cacheOperationDuration.observe({ operation }, duration);
  }

  /**
   * Helper method to track authentication
   */
  trackAuthentication(method: 'login' | 'register' | 'refresh', success: boolean, reason?: string) {
    this.authAttemptsTotal.inc({ method });

    if (!success) {
      this.authFailuresTotal.inc({ method, reason: reason || 'unknown' });
    } else {
      this.authTokensIssued.inc({ type: 'access' });
      this.authTokensIssued.inc({ type: 'refresh' });
    }
  }

  /**
   * Helper method to track security violation
   */
  trackSecurityViolation(type: string, endpoint: string) {
    this.securityViolations.inc({ type, endpoint });
  }
}
