const mongoose = require("mongoose");
const sql = require("mssql");
const { MONGO_URL } = process.env;

// MongoDB Configuration
// const mongoURI = "mongodb://hrms:password121@192.168.1.103:27017/hrms?authSource=admin";
mongoose
  .connect(MONGO_URL, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log("✅ MongoDB Connected"))
  .catch((err) => console.error("❌ MongoDB Connection Error:", err));

// SQL Server Configuration
const sqlConfig = {
  user: "zimyo",
  password: "Passworlui@9#!",
  server: "192.168.1.21",
  database: "SmartOffice",
  options: { encrypt: false, trustServerCertificate: true },
};

// Connect to SQL Server
async function connectSQL() {
  try {
    await sql.connect(sqlConfig);
    console.log("✅ Connected to SQL Server");
  } catch (err) {
    console.error("❌ SQL Connection Error:", err);
  }
}

module.exports = { mongoose, sql, connectSQL };
