export enum WsErrorCode {
  // Authentication errors
  UNAUTHORIZED = 'WS_UNAUTHORIZED',
  TOKEN_EXPIRED = 'WS_TOKEN_EXPIRED',
  INVALID_TOKEN = 'WS_INVALID_TOKEN',

  // Authorization errors
  FORBIDDEN = 'WS_FORBIDDEN',
  NOT_CHANNEL_MEMBER = 'WS_NOT_CHANNEL_MEMBER',

  // Validation errors
  INVALID_DATA = 'WS_INVALID_DATA',
  MISSING_FIELD = 'WS_MISSING_FIELD',

  // Rate limiting
  RATE_LIMIT_EXCEEDED = 'WS_RATE_LIMIT_EXCEEDED',

  // Resource errors
  CHANNEL_NOT_FOUND = 'WS_CHANNEL_NOT_FOUND',
  MESSAGE_NOT_FOUND = 'WS_MESSAGE_NOT_FOUND',
  USER_NOT_FOUND = 'WS_USER_NOT_FOUND',

  // Operation errors
  MESSAGE_SEND_FAILED = 'WS_MESSAGE_SEND_FAILED',
  REACTION_FAILED = 'WS_REACTION_FAILED',
  EDIT_FAILED = 'WS_EDIT_FAILED',
  DELETE_FAILED = 'WS_DELETE_FAILED',

  // Server errors
  INTERNAL_ERROR = 'WS_INTERNAL_ERROR',
  SERVICE_UNAVAILABLE = 'WS_SERVICE_UNAVAILABLE',
}

export interface WsErrorResponse {
  code: WsErrorCode;
  message: string;
  details?: any;
  timestamp: string;
  retryable: boolean;
}

export function createWsError(
  code: WsErrorCode,
  message: string,
  retryable: boolean = false,
  details?: any,
): WsErrorResponse {
  return {
    code,
    message,
    details,
    timestamp: new Date().toISOString(),
    retryable,
  };
}
