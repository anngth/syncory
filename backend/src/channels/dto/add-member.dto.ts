import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

// Distinct name: Swagger needs unique DTO names (workspaces has its own AddMemberDto).
export class AddChannelMemberDto {
  @ApiProperty()
  @IsString()
  userId: string;
}
