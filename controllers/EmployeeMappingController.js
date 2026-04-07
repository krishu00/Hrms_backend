const EmployeeMapping = require("../models/EmployeeMappingModel");
const Employee = require("../models/Employee");
const XLSX = require("xlsx");
const ExcelJS = require("exceljs");

const uploadEmployeeMappings = async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res
        .status(400)
        .json({ success: false, message: "No file uploaded." });
    }

    const workbook = XLSX.read(file.buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json(sheet);

    if (!jsonData.length) {
      return res
        .status(400)
        .json({ success: false, message: "Excel file is empty." });
    }

    const company = req.company;
    // const validEmployeeIds = company.employees.map((emp) => emp.employee_id);
    const validEmployeeIds = await Employee.find({
      company_id: company._id,
    }).distinct("employee_id");

    const successMappings = [];
    const failedMappings = [];

    for (let row of jsonData) {
      const employeeId = String(row.employeeId || "").trim();
      const userId = String(row.userId || "").trim();

      if (!employeeId || !userId) {
        failedMappings.push({ row, reason: "Missing employeeId or userId" });
        continue;
      }

      // 1. Check if employee exists in company
      const existsInCompany = validEmployeeIds.includes(employeeId);
      if (!existsInCompany) {
        failedMappings.push({
          employeeId,
          userId,
          reason: "Employee not found in company",
        });
        continue;
      }

      // 2. Check if mapping already exists
      const existingMapping = await EmployeeMapping.findOne({ employeeId });
      if (existingMapping) {
        failedMappings.push({
          employeeId,
          userId,
          reason: `Mapping already exists: employeeId "${employeeId}" is already linked to smart ID "${existingMapping.userId}".`,
        });
        continue;
      }

      // 3. Prepare for insertion
      successMappings.push({ employeeId, userId });
    }
    if (successMappings.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No biometric mappings inserted. All rows failed.",
        insertedCount: 0,
        failedCount: failedMappings.length,
        failedMappings,
      });
    }

    // 🔧 INSERT into DB
    await EmployeeMapping.insertMany(successMappings);

    return res.status(200).json({
      success: true,
      message: "Biometric mappings processed.",
      insertedCount: successMappings.length,
      failedCount: failedMappings.length,
      failedMappings,
    });
  } catch (error) {
    console.error("Upload error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Server error while uploading mappings.",
      error: error.message,
    });
  }
};

const downloadEmployeeMappingSample = async (req, res) => {
  try {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Biometric Mapping");

    worksheet.columns = [
      { header: "employeeId", key: "employeeId", width: 20 },
      { header: "userId", key: "userId", width: 20 },
    ];

    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true };
    });

    worksheet.addRow({ employeeId: "DE-001", userId: "700101" });
    worksheet.addRow({ employeeId: "DE-002", userId: "700102" });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="sample_biometric_mapping.xlsx"',
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Sample download error:", error.message);
    res
      .status(500)
      .json({ success: false, message: "Failed to generate sample Excel." });
  }
};

const downloadCompanyEmployeesForMapping = async (req, res) => {
  try {
    const company = req.company;
    if (!company) {
      return res.status(400).json({ success: false, message: "Company context missing." });
    }

    // 1. Fetch all active employees for this company
    const employees = await Employee.find({ company_id: company._id })
      .select("employee_id employee_details.name")
      .sort({ employee_id: 1 })
      .lean();

    if (!employees || employees.length === 0) {
      return res.status(404).json({ success: false, message: "No employees found for this company." });
    }

    // ⭐ 2. Fetch existing Biometric Mappings for these employees
    const employeeIds = employees.map(emp => emp.employee_id);
    const existingMappings = await EmployeeMapping.find({ 
      employeeId: { $in: employeeIds } 
    }).lean();

    // ⭐ 3. Create a quick lookup dictionary: { "DE-001": "700101", ... }
    const mappingDict = {};
    existingMappings.forEach(mapping => {
      mappingDict[mapping.employeeId] = mapping.userId;
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Biometric Mapping");

    // Set up headers
    worksheet.columns = [
      { header: "employeeId", key: "employeeId", width: 20 },
      { header: "Employee Name", key: "employeeName", width: 30 },
      { header: "userId", key: "userId", width: 20 },
    ];

    // Style the header row
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE0E0E0" },
      };
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
    });

    // ⭐ 4. Populate rows with existing userId if it exists!
    employees.forEach((emp) => {
      worksheet.addRow({
        employeeId: emp.employee_id,
        employeeName: emp.employee_details?.name || "N/A",
        // Looks up the userId from the dictionary. Leaves blank if not found.
        userId: mappingDict[emp.employee_id] || "", 
      });
    });

    // Apply borders to all rows
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) {
        row.eachCell({ includeEmpty: true }, (cell) => {
          cell.border = {
            top: { style: "thin" },
            left: { style: "thin" },
            bottom: { style: "thin" },
            right: { style: "thin" },
          };
        });
      }
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="company_employees_mapping.xlsx"'
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Download employees error:", error.message);
    res.status(500).json({ success: false, message: "Failed to generate Excel file." });
  }
};

module.exports = {
  uploadEmployeeMappings,
  downloadEmployeeMappingSample,
  downloadCompanyEmployeesForMapping,
};
