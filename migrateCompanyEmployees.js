/**
 * Migration:
 * Old company.employees = [ { employee_details... }, {...} ]   (embedded objects)
 * New company.employees = [ObjectId("..."), ObjectId("...")]  (references)
 *
 * Logic:
 * For every Company:
 * 1) find all Employees by company_id
 * 2) update company.employees = [employee._id]
 */

const mongoose = require("mongoose");
require("dotenv").config();

// ✅ Update path according to your project structure
const Company = require("./models/CompanyModel");
const Employee = require("./models/Employee");

async function migrateCompanyEmployees() {
  try {
    console.log("✅ Starting migration: Company.employees => Employee ObjectIds");

    // ✅ connect DB
    await mongoose.connect(process.env.MONGO_URL);
    console.log("✅ DB Connected");

    const companies = await Company.find({}, { _id: 1, company_code: 1, company_name: 1 });

    console.log(`✅ Total companies found: ${companies.length}`);

    let updatedCount = 0;
    let skippedCount = 0;

    for (const company of companies) {
      // ✅ fetch employees from Employee collection
      const employees = await Employee.find(
        { company_id: company._id },
        { _id: 1 }
      );

      const employeeIds = employees.map((e) => e._id);

      // ✅ if no employees, skip safely
      if (employeeIds.length === 0) {
        skippedCount++;
        console.log(
          `⚠️ Skipped (no employees): ${company.company_name} (${company.company_code})`
        );
        continue;
      }

      // ✅ update company.employees as ObjectId array
      await Company.updateOne(
        { _id: company._id },
        { $set: { employees: employeeIds } }
      );

      updatedCount++;
      console.log(
        `✅ Updated: ${company.company_name} (${company.company_code}) -> employees: ${employeeIds.length}`
      );
    }

    console.log("\n===============================");
    console.log("✅ Migration Completed");
    console.log("Updated Companies:", updatedCount);
    console.log("Skipped Companies:", skippedCount);
    console.log("===============================\n");

    process.exit(0);
  } catch (err) {
    console.error("❌ Migration Failed:", err);
    process.exit(1);
  }
}

migrateCompanyEmployees();
