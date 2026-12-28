function getTransactionSupport(helloResponse) {
  if (!helloResponse || typeof helloResponse !== "object") return "unknown";
  return helloResponse.setName || helloResponse.msg === "isdbgrid"
    ? "supported"
    : "unsupported";
}

function getHealthStatus(databaseReadyState, transactionSupport = "unknown") {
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
      transactions: databaseConnected ? transactionSupport : "unknown",
    },
  };
}

module.exports = { getHealthStatus, getTransactionSupport };
