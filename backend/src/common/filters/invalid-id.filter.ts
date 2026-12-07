import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Error as MongooseError, mongo } from 'mongoose';

/**
 * A malformed id (e.g. GET /messages/not-an-id) used to surface as a 500.
 * It is a client error: answer 400 without echoing internals.
 */
@Catch(MongooseError.CastError, mongo.BSON.BSONError)
export class InvalidIdFilter implements ExceptionFilter {
  catch(_exception: unknown, host: ArgumentsHost) {
    if (host.getType() !== 'http') return;
    const response = host.switchToHttp().getResponse();
    response.status(HttpStatus.BAD_REQUEST).json({
      statusCode: HttpStatus.BAD_REQUEST,
      message: 'Invalid id',
      error: 'Bad Request',
    });
  }
}
