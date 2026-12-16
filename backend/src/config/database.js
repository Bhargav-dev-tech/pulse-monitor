import mongoose from 'mongoose';

export async function connectDatabase(uri) {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    socketTimeoutMS: 5000,
    waitQueueTimeoutMS: 5000,
    retryReads: false,
    bufferCommands: false,
  });
}

export async function isDatabaseReady() {
  const connection = mongoose.connection;
  if (connection.readyState !== mongoose.ConnectionStates.connected) return false;

  try {
    await connection.db.command({ ping: 1 }, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
