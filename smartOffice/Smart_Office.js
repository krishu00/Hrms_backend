const { sql, connectSQL } = require("../util/db");
const { processAttendanceLogs } = require("./attendanceUtils");
const EmployeeMapping = require("../models/EmployeeMappingModel");

/**
 * Get today's date in YYYY-MM-DD format
 */
function getTodayDate() {
  const today = new Date();
  const year = today.getFullYear();

  const month = today.getMonth() + 1; // Month is 1-based for table name
  const format = (date) => date.toISOString().split("T")[0];

  return {
    date: format(today),
    year,
    month,
  };
}

/**
 * Fetch & Update Attendance for Users for Today
 */
async function fetchAndUpdateAttendance() {
  try {
    await connectSQL();
    console.log("✅ Connected to Smart Office SQL Server");

    // Step 2: Fetch all user mappings
    const employeeMappings = await EmployeeMapping.find({}, "userId").lean();
    function getStaticDate(dateString) {
      const d = new Date(dateString); // e.g. "2026-01-02"
      const year = d.getFullYear();
      const month = d.getMonth() + 1;

      return {
        date: dateString, // YYYY-MM-DD
        year,
        month,
      };
    }
    // Filter out empty, null, or undefined userIds
    const userIds = employeeMappings
      .map((m) => m.userId)
      .filter(
        (id) => id !== null && id !== undefined && id !== "" && !isNaN(id)
      );

    if (!userIds.length) {
      console.warn(
        "⚠️ No valid user IDs found in Employee Mapping. Skipping process."
      );
      return;
    }

    console.log(`👥 Found ${userIds.length} valid mapped users.`);

    const { date, year, month } = getTodayDate();
    // const { date, year, month } = getStaticDate("2025-12-01");

    const tableName = `[SmartOffice].[dbo].[DeviceLogs_${month}_${year}]`;

    const query = `
      SELECT UserId, DeviceId, LogDate
      FROM ${tableName}
      WHERE UserId IN (${userIds.join(",")})
      AND CAST(LogDate AS DATE) = {d '${date}'}
    `;   
    //  const query = `  
    //   SELECT UserId, DeviceId, LogDate
    //   FROM ${tableName}
    //   WHERE UserId IN (${userIds.join(",")})
    //     AND LogDate >= '2026-02-01T00:00:00'  
    //     AND LogDate <  '2026-02-28T00:00:00'
    //   ORDER BY UserId, LogDate
    // `;

    const result = await sql.query(query);
    console.log(
      `🔍 Logs found for ${result.recordset.length} entries on ${date}.`
    );

    // 🔹 PRINT ALL RAW PUNCH LOGS (NO TIMEZONE CHANGES)
    // result.recordset.forEach((log, index) => {
    // console.log(
    //   `UserId=${log.UserId} | LogDate=${log.LogDate.toISOString()}`
    // );
    // });
    await processAttendanceLogs(result.recordset);
  } catch (err) {
    console.error("❌ Error fetching today's attendance data:", err);
  }
}

module.exports = { fetchAndUpdateAttendance };
