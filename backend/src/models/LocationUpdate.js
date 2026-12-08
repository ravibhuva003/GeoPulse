import mongoose from 'mongoose';

const locationUpdateSchema = new mongoose.Schema(
  {
    locationSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LocationSession',
      required: true,
      index: true,
    },
    sharingLinkId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SharingLink',
      required: true,
      index: true,
    },
    sessionId: {
      type: String,
      required: true,
      index: true,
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
    recordedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    collection: 'LocationUpdates',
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

export const LocationUpdate = mongoose.model('LocationUpdate', locationUpdateSchema);
