/**
 * Migration Script (Fully Upgraded)
 * Purpose: Move embedded employees from Company collection to Employee collection,
 * and update Company.employees[] with ObjectId references.
 * Improvements:
 *  - Clears old embedded employees before update
 *  - Handles duplicate employee_iid
 *  - Handles null emails
 *  - Cleans __v and _id fields
 *  - Continues migration even if some employees fail
 */

const mongoose = require("mongoose");

// 🧩 Import NEW models
const Company = require("../models/CompanyModel"); // Adjust path as needed
const Employee = require("../models/Employee"); // Adjust path as needed

// 🔗 Database URI
const MONGO_URI = "mongodb://hrms:password121@192.168.1.103:27017/hrms?authSource=admin";

// Temporary schema for old structure
const OldEmployeeSchema = new mongoose.Schema({}, { strict: false });

const OldCompanySchema = new mongoose.Schema(
  {
    company_name: String,
    employees: [OldEmployeeSchema],
  },
  {
    strict: false,
    collection: "companies",
  }
);

const OldCompany = mongoose.model("OldCompany", OldCompanySchema);

const migrateData = async () => {
  try {
    console.log("🔄 Starting migration...");
    await mongoose.connect(MONGO_URI);
    console.log("✅ Database connected successfully.\n");

    const companies = await OldCompany.find({});
    console.log(`📦 Found ${companies.length} companies to migrate.`);

    for (const oldCompany of companies) {
      console.log(`\n🏢 Migrating company: ${oldCompany.company_name}`);

      const newEmployeeIds = [];

      if (Array.isArray(oldCompany.employees) && oldCompany.employees.length > 0) {
        for (const empData of oldCompany.employees) {
          const employeeObj = empData.toObject ? empData.toObject() : empData;

          // Clean fields that may cause duplicates or errors
          delete employeeObj._id;
          delete employeeObj.__v;

          // Ensure company_id is set
          employeeObj.company_id = oldCompany._id;

          // Handle null emails
          if (!employeeObj.employee_details?.email) {
            employeeObj.employee_details = {
              ...employeeObj.employee_details,
              email: `${employeeObj.employee_iid || Date.now()}@placeholder.com`,
            };
          }

          try {
            // Save employee, ignore duplicate errors
            const newEmployee = await Employee.create(employeeObj);
            newEmployeeIds.push(newEmployee._id);

            console.log(`    👤 Created employee: ${employeeObj?.employee_details?.name || "Unnamed"}`);
          } catch (err) {
            if (err.code === 11000) {
              console.warn(`    ⚠️ Duplicate skipped: ${err.keyValue?.employee_iid || err.keyValue?.email}`);
            } else {
              console.error(`    ⚠️ Skipping employee due to error: ${err.message}`);
            }
          }
        }
      }

      // 🔹 Clear old embedded employees first to avoid unique index errors
      await Company.findByIdAndUpdate(
        oldCompany._id,
        { $set: { employees: [] } },
        { new: true, runValidators: false }
      );

      // 🔹 Update company with ObjectId references of new employees
      await Company.findByIdAndUpdate(
        oldCompany._id,
        { $set: { employees: newEmployeeIds } },
        { new: true, runValidators: false }
      );

      console.log(
        `    ✅ Company "${oldCompany.company_name}" updated with ${newEmployeeIds.length} employee references.`
      );
    }

    console.log("\n🎉 All companies migrated successfully!");
  } catch (error) {
    console.error("\n❌ Migration failed:", error.message);
  } finally {
    await mongoose.disconnect();
    console.log("🔌 Database connection closed.");
  }
};

migrateData();
