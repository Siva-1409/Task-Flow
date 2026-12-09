import mysql from 'mysql2/promise';

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME || 'taskflow_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  connectTimeout: 10000,
  dateStrings: ['DATE'],
  timezone: 'Z',
});

export async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

export async function withTransaction(callback) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // Ignore rollback errors if connection dropped
    }
    throw error;
  } finally {
    connection.release();
  }
}

export function isDatabaseUnavailableError(error) {
  const code = error?.code || error?.cause?.code;
  return (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ENOTFOUND' ||
    code === 'ER_ACCESS_DENIED_ERROR' ||
    code === 'ER_BAD_DB_ERROR' ||
    code === 'PROTOCOL_CONNECTION_LOST'
  );
}

export function getSafeErrorResponse(error, fallbackMessage) {
  if (isDatabaseUnavailableError(error)) {
    return {
      status: 503,
      message:
        'Database connection unavailable. Please verify that MySQL is running and DB_HOST, DB_USER, DB_PASSWORD, and DB_NAME are configured in .env.',
    };
  }
  return {
    status: 500,
    message: fallbackMessage,
  };
}

export { pool };
