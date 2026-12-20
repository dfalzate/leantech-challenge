import mongoose, { type Connection } from 'mongoose'

/** True while we close the connection on purpose, so that isn't reported as a lost connection. */
let closing = false

/**
 * Fails within 5 s when MongoDB is unreachable instead of buffering operations indefinitely.
 * After connecting, connection drops and errors are logged; the driver keeps retrying on its own.
 */
export async function connectMongo(url: string): Promise<Connection> {
  closing = false
  const { connection } = await mongoose.connect(url, {
    serverSelectionTimeoutMS: 5000,
  })

  connection.on('disconnected', () => {
    if (!closing) console.error('MongoDB connection lost, retrying')
  })
  connection.on('reconnected', () => {
    console.log('MongoDB reconnected')
  })
  connection.on('error', (error: Error) => {
    console.error(`MongoDB error: ${error.message}`)
  })

  return connection
}

export async function disconnectMongo(): Promise<void> {
  closing = true
  await mongoose.disconnect()
}
