import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

/**
 * Validator to check if a string is a valid emoji
 * Prevents injection attacks via reaction feature
 */
@ValidatorConstraint({ async: false })
export class IsEmojiConstraint implements ValidatorConstraintInterface {
  // Comprehensive emoji regex covering most common emojis
  private readonly emojiRegex = /^(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)$/u;

  // Whitelist of allowed emoji unicode ranges for additional security
  private readonly allowedRanges = [
    [0x1f600, 0x1f64f], // Emoticons
    [0x1f300, 0x1f5ff], // Misc Symbols and Pictographs
    [0x1f680, 0x1f6ff], // Transport and Map
    [0x1f1e0, 0x1f1ff], // Regional country flags
    [0x2600, 0x26ff], // Misc symbols
    [0x2700, 0x27bf], // Dingbats
    [0xfe00, 0xfe0f], // Variation selectors
    [0x1f900, 0x1f9ff], // Supplemental Symbols and Pictographs
    [0x1f018, 0x1f270], // Various symbols
    [0x238c, 0x2454], // Misc items
    [0x20d0, 0x20ff], // Combining Diacritical Marks for Symbols
  ];

  validate(text: string): boolean {
    if (!text || typeof text !== 'string') {
      return false;
    }

    // Basic length check - emojis should be short
    if (text.length > 10) {
      return false;
    }

    // Check if it matches emoji regex
    if (!this.emojiRegex.test(text)) {
      return false;
    }

    // Additional security: check if codepoints are in allowed ranges
    const codePoint = text.codePointAt(0);
    if (!codePoint) {
      return false;
    }

    // Check if codepoint is in allowed ranges
    const isInRange = this.allowedRanges.some(
      ([start, end]) => codePoint >= start && codePoint <= end,
    );

    if (!isInRange) {
      return false;
    }

    // Prevent ZWJ (Zero Width Joiner) exploits
    if (text.includes('\u200D') && text.length > 4) {
      return false; // Complex multi-part emojis might be exploits
    }

    return true;
  }

  defaultMessage(): string {
    return 'Invalid emoji format. Please use a standard emoji.';
  }
}

/**
 * Decorator to validate emoji format
 * Usage: @IsEmoji() in DTO classes
 */
export function IsEmoji(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsEmojiConstraint,
    });
  };
}

/**
 * Alternative: Simple whitelist approach for stricter control
 * Only allows commonly used emojis
 */
@ValidatorConstraint({ async: false })
export class IsCommonEmojiConstraint implements ValidatorConstraintInterface {
  // Whitelist of common emojis
  private readonly commonEmojis = new Set([
    '👍',
    '👎',
    '❤️',
    '😀',
    '😂',
    '😊',
    '😍',
    '🤔',
    '😢',
    '😭',
    '😡',
    '🎉',
    '🔥',
    '💯',
    '✅',
    '❌',
    '👏',
    '🙌',
    '💪',
    '🚀',
    '⭐',
    '✨',
    '💡',
    '📝',
    '📱',
    '💻',
    '🖥️',
    '⌨️',
    '🖱️',
    '🎯',
    '📌',
    '🔔',
    '⚡',
    '🌟',
    '💎',
    '🏆',
    '🎁',
    '🎈',
    '🎊',
    '🎓',
    '📚',
    '📖',
    '📝',
    '✏️',
    '📧',
    '📮',
    '📬',
    '📭',
    '🤝',
    '👋',
    '🙏',
    '👌',
    '✌️',
    '🤘',
    '🤞',
    '🤟',
  ]);

  validate(text: string): boolean {
    if (!text || typeof text !== 'string') {
      return false;
    }

    // Remove variation selector (makes ❤️ match ❤)
    const normalized = text.replace(/\uFE0F/g, '');

    return this.commonEmojis.has(text) || this.commonEmojis.has(normalized);
  }

  defaultMessage(): string {
    return 'Emoji not in allowed list. Please use a common emoji.';
  }
}

/**
 * Decorator for strict emoji whitelist
 * Usage: @IsCommonEmoji() in DTO classes
 */
export function IsCommonEmoji(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsCommonEmojiConstraint,
    });
  };
}

/**
 * Utility function to sanitize emoji input
 * Removes potentially dangerous characters
 */
export function sanitizeEmoji(input: string): string {
  if (!input || typeof input !== 'string') {
    return '';
  }

  // Remove control characters and other dangerous Unicode
  return input
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '') // Control chars
    .replace(/[\u2028\u2029]/g, '') // Line/paragraph separators
    .replace(/\uFEFF/g, '') // Zero-width no-break space
    .trim()
    .substring(0, 10); // Max length
}
