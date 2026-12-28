function getHealthStatus(databaseReadyState) {
  const databaseConnected = databaseReadyState === 1;
  return {
    httpStatus: databaseConnected ? 200 : 503,
    body: {
      success: databaseConnected,
      status: databaseConnected ? "healthy" : "degraded",
      message: databaseConnected
        ? "KARVIO API is running"
        : "KARVIO API is running but the database is unavailable",
      database: databaseConnected ? "connected" : "disconnected",
    },
  };
}

module.exports = { getHealthStatus };
