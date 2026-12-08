import mongoose from 'mongoose';

const locationSessionSchema = new mongoose.Schema(
  {
    sharingLinkId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SharingLink',
      required: true,
      index: true,
    },
    sessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    displayName: {
      type: String,
      trim: true,
      maxlength: 80,
      default: null,
    },
    latitude: {
      type: Number,
      required: true,
      min: -90,
      max: 90,
    },
    longitude: {
      type: Number,
      required: true,
      min: -180,
      max: 180,
    },
    accuracy: {
      type: Number,
      required: true,
      min: 0,
    },
    consentAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    lastUpdatedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    sharingStatus: {
      type: String,
      enum: ['active', 'stopped', 'expired'],
      default: 'active',
      index: true,
    },
    stoppedAt: {
      type: Date,
      default: null,
    },
    updateCount: {
      type: Number,
      default: 1,
    },
  },
  {
    collection: 'LocationSessions',
    versionKey: false,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        return ret;
      },
    },
  }
);

export const LocationSession = mongoose.model('LocationSession', locationSessionSchema);
