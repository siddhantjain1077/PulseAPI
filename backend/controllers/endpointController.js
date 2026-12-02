
const db = require("../config/db");
const { checkSingleEndpoint } = require("../services/apiChecker");

// Add a new endpoint
exports.addEndpoint = async (req, res) => {
  const { name, url, method, category } = req.body;
  const userId = req.user.id;

  if (!name || !url) {
    return res.status(400).json({
      message: "Name and URL are required",
    });
  }

  try {
    const sql = `
      INSERT INTO endpoints
      (user_id, name, url, method, category)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id
    `;

    const result = await db.query(sql, [
      userId,
      name,
      url,
      method || "GET",
      category || "General",
    ]);

    return res.status(201).json({
      message: "Endpoint added successfully",
      endpointId: result.rows[0].id,
    });
  } catch (error) {
    console.error("Add endpoint error:", error.message);

    return res.status(500).json({
      message: "Failed to add endpoint",
      error: error.message,
    });
  }
};

// Manually check an endpoint
exports.checkEndpointNow = async (req, res) => {
  const endpointId = req.params.id;
  const userId = req.user.id;

  try {
    const result = await db.query(
      "SELECT * FROM endpoints WHERE id = $1 AND user_id = $2",
      [endpointId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Endpoint not found",
      });
    }

    await checkSingleEndpoint(result.rows[0]);

    const updatedResult = await db.query(
      "SELECT * FROM endpoints WHERE id = $1 AND user_id = $2",
      [endpointId, userId]
    );

    return res.json({
      message: "Endpoint checked successfully",
      endpoint: updatedResult.rows[0],
    });
  } catch (error) {
    console.error("Manual endpoint check error:", error.message);

    return res.status(500).json({
      message: "Manual check failed",
      error: error.message,
    });
  }
};

// Get one endpoint
exports.getEndpointById = async (req, res) => {
  const endpointId = req.params.id;
  const userId = req.user.id;

  try {
    const result = await db.query(
      "SELECT * FROM endpoints WHERE id = $1 AND user_id = $2",
      [endpointId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Endpoint not found",
      });
    }

    return res.json(result.rows[0]);
  } catch (error) {
    console.error("Get endpoint error:", error.message);

    return res.status(500).json({
      message: "Failed to fetch endpoint",
      error: error.message,
    });
  }
};

// Get endpoint monitoring logs
exports.getEndpointLogs = async (req, res) => {
  const endpointId = req.params.id;
  const userId = req.user.id;

  try {
    const endpointResult = await db.query(
      "SELECT id FROM endpoints WHERE id = $1 AND user_id = $2",
      [endpointId, userId]
    );

    if (endpointResult.rows.length === 0) {
      return res.status(404).json({
        message: "Endpoint not found",
      });
    }

    const logsResult = await db.query(
      `SELECT *
       FROM api_logs
       WHERE endpoint_id = $1
       ORDER BY checked_at DESC
       LIMIT 100`,
      [endpointId]
    );

    return res.json(logsResult.rows);
  } catch (error) {
    console.error("Get endpoint logs error:", error.message);

    return res.status(500).json({
      message: "Failed to fetch logs",
      error: error.message,
    });
  }
};

// Get all endpoints belonging to the logged-in user
exports.getEndpoints = async (req, res) => {
  const userId = req.user.id;

  try {
    const result = await db.query(
      `SELECT *
       FROM endpoints
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("Get endpoints error:", error.message);

    return res.status(500).json({
      message: "Failed to fetch endpoints",
      error: error.message,
    });
  }
};

// Delete an endpoint
exports.deleteEndpoint = async (req, res) => {
  const endpointId = req.params.id;
  const userId = req.user.id;

  try {
    const result = await db.query(
      "DELETE FROM endpoints WHERE id = $1 AND user_id = $2",
      [endpointId, userId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        message: "Endpoint not found",
      });
    }

    return res.json({
      message: "Endpoint deleted successfully",
    });
  } catch (error) {
    console.error("Delete endpoint error:", error.message);

    return res.status(500).json({
      message: "Failed to delete endpoint",
      error: error.message,
    });
  }
};

// Bulk import endpoints
exports.bulkImportEndpoints = async (req, res) => {
  const userId = req.user.id;
  const { endpoints } = req.body;

  if (!Array.isArray(endpoints) || endpoints.length === 0) {
    return res.status(400).json({
      message: "Endpoints array is required",
    });
  }

  try {
    const values = [];
    const placeholders = [];

    endpoints.forEach((endpoint, index) => {
      const offset = index * 5;

      placeholders.push(
        `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5})`
      );

      values.push(
        userId,
        endpoint.name,
        endpoint.url,
        endpoint.method || "GET",
        endpoint.category || "General"
      );
    });

    const sql = `
      INSERT INTO endpoints
      (user_id, name, url, method, category)
      VALUES ${placeholders.join(", ")}
    `;

    const result = await db.query(sql, values);

    return res.status(201).json({
      message: `${result.rowCount} endpoints imported successfully`,
    });
  } catch (error) {
    console.error("Bulk import error:", error.message);

    return res.status(500).json({
      message: "Bulk import failed",
      error: error.message,
    });
  }
};

// Public status page
exports.getPublicStatus = async (req, res) => {
  const userId = req.params.userId;

  try {
    const result = await db.query(
      `SELECT
        id, name, url, method, category, status, response_time,
        uptime_percentage, last_checked_at
       FROM endpoints
       WHERE user_id = $1
       ORDER BY category ASC, name ASC`,
      [userId]
    );

    const endpoints = result.rows;
    const total = endpoints.length;
    const down = endpoints.filter((item) => item.status === "DOWN").length;
    const up = endpoints.filter((item) => item.status === "UP").length;

    let overallStatus = "All Systems Operational";

    if (total === 0) {
      overallStatus = "No APIs Available";
    } else if (down > 0) {
      overallStatus = "Some Systems Are Down";
    }

    return res.json({
      overallStatus,
      total,
      up,
      down,
      endpoints,
    });
  } catch (error) {
    console.error("Public status error:", error.message);

    return res.status(500).json({
      message: "Failed to fetch public status",
      error: error.message,
    });
  }
};

// Get incidents belonging to the logged-in user
exports.getIncidents = async (req, res) => {
  const userId = req.user.id;

  try {
    const result = await db.query(
      `SELECT
        incidents.*,
        endpoints.name AS endpoint_name,
        endpoints.url AS endpoint_url
       FROM incidents
       JOIN endpoints ON incidents.endpoint_id = endpoints.id
       WHERE endpoints.user_id = $1
       ORDER BY incidents.started_at DESC`,
      [userId]
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("Get incidents error:", error.message);

    return res.status(500).json({
      message: "Failed to fetch incidents",
      error: error.message,
    });
  }
};
