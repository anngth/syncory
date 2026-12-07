import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum UserStatus {
  ONLINE = 'online',
  OFFLINE = 'offline',
  AWAY = 'away',
  DO_NOT_DISTURB = 'dnd',
}

@Schema({ timestamps: true })
export class User extends Document {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true, select: false }) // Hide password by default in queries
  password: string;

  @Prop({ required: true, unique: true, trim: true })
  username: string;

  @Prop({ required: true, trim: true })
  fullName: string;

  @Prop({ default: null })
  avatar: string;

  @Prop({ default: null })
  bio: string;

  @Prop({ default: null })
  phone: string;

  @Prop({ default: null })
  timezone: string;

  @Prop({ type: String, enum: UserStatus, default: UserStatus.OFFLINE })
  status: UserStatus;

  @Prop({ default: null })
  statusMessage: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Workspace' }], default: [] })
  workspaces: Types.ObjectId[];

  @Prop({ default: Date.now })
  lastLogin: Date;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ default: false })
  isEmailVerified: boolean;

  @Prop({ default: null, select: false }) // Hide sensitive token
  emailVerificationToken: string;

  @Prop({ default: null, select: false }) // Hide sensitive token
  passwordResetToken: string;

  @Prop({ default: null })
  passwordResetExpires: Date;

  @Prop({ type: Object, default: {} })
  preferences: {
    notifications?: {
      email?: boolean;
      push?: boolean;
      desktop?: boolean;
    };
    theme?: string;
    language?: string;
  };
}

export const UserSchema = SchemaFactory.createForClass(User);

// Indexes
// email and username are indexed by `unique: true` on the props
UserSchema.index({ workspaces: 1 });
UserSchema.index({ createdAt: -1 });
