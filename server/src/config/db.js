import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

export const connectDB = async () => {
  const maxDelay = 60000; // 1 minute
  let attempt = 0;
  while (true) {
    try {
      attempt += 1;
      const conn = await mongoose.connect(process.env.MONGO_URI, {
        serverSelectionTimeoutMS: 10000,
      });
      logger.info(`MongoDB connected: ${conn.connection.host}`);
      return conn;
    } catch (error) {
      const delay = Math.min(1000 * Math.pow(2, attempt), maxDelay);
      logger.error(
        `MongoDB connection failed (attempt ${attempt}): ${error.message}. Retrying in ${Math.round(
          delay / 1000,
        )}s`,
      );
      // Wait before retrying (non-blocking)
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
};

export const disconnectDB = async () => {
  try {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  } catch (error) {
    logger.error(`MongoDB disconnect failed: ${error.message}`);
  }
};
