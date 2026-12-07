import { IsString, IsNotEmpty, IsMongoId } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RefreshTokenDto {
  @ApiProperty({ description: 'Valid MongoDB ObjectId of the user' })
  @IsMongoId({ message: 'userId must be a valid MongoDB ObjectId' })
  @IsNotEmpty()
  userId: string;

  @ApiProperty({ description: 'JWT refresh token' })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}
