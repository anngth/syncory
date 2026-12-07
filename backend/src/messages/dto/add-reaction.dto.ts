import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { IsEmoji } from '../validators/emoji.validator';

export class AddReactionDto {
  @ApiProperty({
    example: '👍',
    description: 'A valid emoji character. Only standard emojis are allowed.',
  })
  @IsString()
  @IsNotEmpty()
  @IsEmoji({ message: 'Invalid emoji. Please use a standard emoji reaction.' })
  emoji: string;
}
