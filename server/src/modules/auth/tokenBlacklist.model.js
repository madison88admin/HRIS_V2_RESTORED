import mongoose from 'mongoose';

/**
 * TokenBlacklist stores revoked JWT IDs (jti) until their natural expiration.
 * Documents are auto-removed by MongoDB TTL once expiresAt is reached.
 */
const tokenBlacklistSchema = new mongoose.Schema(
  {
    /** Unique JWT ID claim to revoke. */
    jti: {
      type: String,
      required: true,
      trim: true,
      unique: true,
      index: true,
    },

    /** User linked to the revoked token. */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    /** Exact time when the token naturally expires. */
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

// Auto-delete blacklist entries right when token expiration time is reached.
tokenBlacklistSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('TokenBlacklist', tokenBlacklistSchema);
