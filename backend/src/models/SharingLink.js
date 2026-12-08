import mongoose from 'mongoose';

const sharingLinkSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    encryptedToken: {
      type: String,
      select: false,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['active', 'revoked', 'expired'],
      default: 'active',
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'SharingLinks',
    versionKey: false,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.tokenHash;
        delete ret.encryptedToken;
        return ret;
      },
    },
  }
);

sharingLinkSchema.methods.isCurrentlyActive = function () {
  if (this.status !== 'active') return false;
  return new Date(this.expiresAt).getTime() > Date.now();
};

export const SharingLink = mongoose.model('SharingLink', sharingLinkSchema);
