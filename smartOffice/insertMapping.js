const { mongoose } = require("../util/db");
const EmployeeMapping = require("../models/EmployeeMappingModel");

// Function to insert mappings
async function insertMappings() {
  console.log("insertMappings runnnn");

  try {
    const mappings = [
      { employeeId: "DAK-0014", userId: "7168" },
      { employeeId: "DAK-0015", userId: "7178" },
      { employeeId: "DAK-0030", userId: "7139" },
      { employeeId: "DAK-0034", userId: "7162" },
      { employeeId: "DAK-0035", userId: "7167" },
      { employeeId: "DAK-0038", userId: "185" },
    ];

    await EmployeeMapping.insertMany(mappings);
    console.log("✅ Employee mappings inserted successfully!");
  } catch (err) {
    console.error("❌ Error inserting mappings:", err);
  } finally {
    mongoose.connection.close();
  }
}

// Run the function
insertMappings();
module.exports = { insertMappings };
