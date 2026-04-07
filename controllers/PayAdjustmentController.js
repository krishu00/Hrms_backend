const ExcelJS = require("exceljs");
const fs = require("fs");
const Employee = require("../models/Employee");
const SalaryComponent = require("../models/SalaryComponentModel");
const Company = require("../models/CompanyModel");
const PayAdjustment = require("../models/PayAdjustmentModel");

module.exports.downloadSalaryAdjustmentExcel = async (req, res) => {
  try {
    const { companyCode, month, year, periodKey } = req.query;

    if (!companyCode || !periodKey) {
      return res.status(400).json({ success: false, message: "Company code and PeriodKey are required" });
    }

    // Fetch Company Data
    const company = await Company.findOne({ company_code: Number(companyCode) });
    if (!company) {
      return res.status(404).json({ success: false, message: "Company not found" });
    }

    // Fetch Variable Components
    const variableComponents = await SalaryComponent.find({ variable_component: true }).sort({ name: 1 });

    // Fetch Employees
    const employees = await Employee.find({ company_id: company._id })
      .select("employee_id employee_details.name joining_date")
      .sort({ employee_id: 1 });

    if (!employees || employees.length === 0) {
      return res.status(404).json({ success: false, message: "No employees found." });
    }

    // Fetch Existing Adjustments for this specific Pay Cycle!
    const existingAdjustments = {};
    const records = await PayAdjustment.find({
      company_id: company._id,
      "period.periodKey": periodKey,
    });

    records.forEach((record) => {
      existingAdjustments[record.employee_id] = {};
      record.adjustments.forEach((adj) => {
        existingAdjustments[record.employee_id][adj.component_name.trim().toLowerCase()] = adj.amount;
      });
    });

    // Create Workbook
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Pay adjustments");

    // Headers
    const companyRow = worksheet.addRow([company.company_name]);
    companyRow.font = { bold: true, size: 14 };
    worksheet.mergeCells("A1:D1");

    const monthRow = worksheet.addRow([`Monthly Component for the month of : ${month}-${year}`]);
    monthRow.font = { bold: true };
    worksheet.mergeCells("A2:D2");

    const locRow = worksheet.addRow([`Location : ${company.company_address || "N/A"}`]);
    worksheet.mergeCells("A3:D3");

    worksheet.addRow([]); // Empty Row 4
    worksheet.addRow([]); // Empty Row 5

    // Dynamic Columns
    const headerRowValues = ["Sl No", "Code", "Name", "Date of Joining"];
    variableComponents.forEach((comp) => {
      headerRowValues.push(comp.name);
    });

    const headerRow = worksheet.addRow(headerRowValues);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0E0E0" } };
      cell.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
    });

    worksheet.getColumn(1).width = 8;
    worksheet.getColumn(2).width = 15;
    worksheet.getColumn(3).width = 30;
    worksheet.getColumn(4).width = 18;
    for (let i = 5; i < 5 + variableComponents.length; i++) {
      worksheet.getColumn(i).width = 15;
    }

    // Populate Rows
    employees.forEach((emp, index) => {
      const rowValues = [
        index + 1,
        emp.employee_id,
        emp.employee_details?.name || "N/A",
        emp.joining_date ? new Date(emp.joining_date).toISOString().split("T")[0] : "",
      ];

      // Insert amounts if they exist
      variableComponents.forEach((comp) => {
        const existingAmount = existingAdjustments[emp.employee_id]?.[comp.name.trim().toLowerCase()];
        rowValues.push(existingAmount !== undefined ? existingAmount : "");
      });

      const dataRow = worksheet.addRow(rowValues);
      dataRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
      });
    });

    // Stream Directly to Response (No File System Writes Needed)
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename=Salary_Adjustment_${companyCode}_${month}_${year}.xlsx`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Error generating excel:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports.uploadSalaryPayAdjustment = async (req, res) => {
  let filePath = null;
  try {
    if (!req.file) return res.status(400).json({ success: false, message: "No file uploaded" });

    filePath = req.file.path;
    const { companyCode, periodKey, startDate, endDate, uploadedBy } = req.body;

    if (!companyCode || !periodKey || !startDate || !endDate) {
      throw new Error("Missing required Date or Context fields.");
    }

    const company = await Company.findOne({ company_code: Number(companyCode) });
    if (!company) throw new Error("Company not found");

    const allComponents = await SalaryComponent.find({ variable_component: true });
    const componentMap = {};
    allComponents.forEach((comp) => {
      const data = { _id: comp._id, name: comp.name, type: comp.pay_type };
      componentMap[comp.name.trim().toLowerCase()] = data;
      if (comp.abbreviation) componentMap[comp.abbreviation.trim().toLowerCase()] = data;
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const worksheet = workbook.getWorksheet("Pay adjustments") || workbook.worksheets[0];

    let headerRowIndex = -1;
    worksheet.eachRow((row, rowNumber) => {
      if (headerRowIndex !== -1) return;
      row.eachCell((cell) => {
        if (cell.value && cell.value.toString().trim().toLowerCase() === "code") {
          headerRowIndex = rowNumber;
        }
      });
    });

    if (headerRowIndex === -1) throw new Error("Could not find 'Code' column.");

    const headerRow = worksheet.getRow(headerRowIndex);
    const columnMapping = {};
    const staticHeaders = ["sl no", "code", "name", "date of joining"];

    headerRow.eachCell((cell, colNumber) => {
      const headerText = cell.value ? cell.value.toString().trim().toLowerCase() : "";
      if (!staticHeaders.includes(headerText) && componentMap[headerText]) {
        columnMapping[colNumber] = componentMap[headerText];
      }
    });

    const bulkOperations = [];
    const failedRows = [];

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber <= headerRowIndex) return;

      const employeeCode = row.getCell(2).value;
      const employeeName = row.getCell(3).value;

      if (!employeeCode) return;

      const adjustmentsList = [];
      let rowHasError = false;
      let rowErrorMsg = "";

      Object.keys(columnMapping).forEach((colIndex) => {
        let amount = row.getCell(Number(colIndex)).value;
        if (amount !== null && amount !== undefined && amount !== "") {
          if (typeof amount === "object" && amount.result) amount = amount.result;
          const parsedAmount = parseFloat(amount);
          
          if (isNaN(parsedAmount)) {
            rowHasError = true;
            rowErrorMsg += `Invalid amount for ${columnMapping[colIndex].name}; `;
          } else if (parsedAmount !== 0) {
            adjustmentsList.push({
              component_id: columnMapping[colIndex]._id,
              component_name: columnMapping[colIndex].name,
              amount: parsedAmount,
              type: columnMapping[colIndex].type,
              remarks: "Imported via Excel",
            });
          }
        }
      });

      if (rowHasError) {
        failedRows.push({ code: employeeCode, name: employeeName, reason: rowErrorMsg });
      } else if (adjustmentsList.length > 0) {
        bulkOperations.push({
          updateOne: {
            filter: {
              company_id: company._id,
              employee_id: employeeCode.toString(),
              "period.periodKey": periodKey,
            },
            update: {
              $set: {
                employee_name: employeeName ? employeeName.toString() : "Unknown",
                period: { startDate, endDate, periodKey },
                adjustments: adjustmentsList,
                is_processed: false,
                created_by: uploadedBy || "System",
              },
            },
            upsert: true,
          },
        });
      }
    });

    let result = { nUpserted: 0, nModified: 0 };
    if (bulkOperations.length > 0) {
      result = await PayAdjustment.bulkWrite(bulkOperations);
    }

    let errorFileBase64 = null;
    if (failedRows.length > 0) {
      const errorWorkbook = new ExcelJS.Workbook();
      const errorSheet = errorWorkbook.addWorksheet("Errors");
      errorSheet.columns = [
        { header: "Code", key: "code", width: 15 },
        { header: "Name", key: "name", width: 20 },
        { header: "Error", key: "reason", width: 50 },
      ];
      failedRows.forEach((f) => errorSheet.addRow(f));
      const buffer = await errorWorkbook.xlsx.writeBuffer();
      errorFileBase64 = buffer.toString("base64");
    }

    await fs.promises.unlink(filePath);

    return res.status(200).json({
      success: true,
      message: bulkOperations.length > 0 ? "Adjustments saved" : "No data found",
      stats: { processedRows: bulkOperations.length, failedRows: failedRows.length, period: periodKey },
      errorReport: errorFileBase64,
    });
  } catch (error) {
    if (filePath && fs.existsSync(filePath)) await fs.promises.unlink(filePath).catch(() => {});
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports.saveEmployeeAdjustment = async (req, res) => {
  try {
    const { companyCode, employeeId, periodKey, startDate, endDate, adjustments, uploadedBy } = req.body;

    if (!companyCode || !employeeId || !periodKey) {
      return res.status(400).json({ success: false, message: "Missing required fields." });
    }

    const company = await Company.findOne({ company_code: Number(companyCode) });
    const employee = await Employee.findOne({ employee_id: employeeId, company_id: company._id });

    if (!company || !employee) throw new Error("Company or Employee not found");

    // Extract IDs and Names from the incoming adjustments
    const incomingIds = adjustments.map((a) => a.componentId || a.component_id).filter(Boolean);
    const incomingNames = adjustments.map((a) => a.component_name).filter(Boolean);

    // Find components by ID OR by Name (to be safe)
    const components = await SalaryComponent.find({
      $or: [
        { _id: { $in: incomingIds } },
        { name: { $in: incomingNames } }
      ]
    });

    const componentMap = {};
    components.forEach((comp) => { 
      // Map by ID
      componentMap[comp._id.toString()] = comp; 
      // Map by Name (lowercase for case-insensitive matching)
      componentMap[comp.name.toLowerCase().trim()] = comp;
    });

    const formattedAdjustments = [];
    adjustments.forEach((item) => {
      const parsedAmount = parseFloat(item.amount);
      
      // Allow 0, but skip NaN
      if (isNaN(parsedAmount)) return;

      // Try finding the component in the map by ID first, then by Name
      const comp = componentMap[item.componentId || item.component_id] || 
                   componentMap[item.component_name?.toLowerCase().trim()];
      
      if (!comp) {
        console.log(`Component not found for: ${item.component_name}`);
        return;
      }

      formattedAdjustments.push({
        component_id: comp._id,
        component_name: comp.name,
        amount: parsedAmount,
        type: comp.pay_type,
        remarks: "Manual Entry",
      });
    });

    // If the list is empty because all amounts were cleared/invalid
    if (!formattedAdjustments.length) {
      await PayAdjustment.findOneAndDelete({
        company_id: company._id,
        employee_id: employeeId,
        "period.periodKey": periodKey,
      });
      return res.status(200).json({ success: true, message: "Adjustments cleared." });
    }

    const doc = await PayAdjustment.findOneAndUpdate(
      { company_id: company._id, employee_id: employeeId, "period.periodKey": periodKey },
      {
        $set: {
          employee_name: employee.employee_details.name,
          employee_ref: employee._id,
          period: { startDate, endDate, periodKey },
          adjustments: formattedAdjustments,
          is_processed: false,
          created_by: uploadedBy || "System",
        },
      },
      { upsert: true, new: true }
    );

    return res.status(200).json({ success: true, message: "Saved.", data: doc });
  } catch (error) {
    console.error("Save Adjustment Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports.getPayAdjustments = async (req, res) => {
  try {
    const { companyCode, periodKey } = req.query;

    if (!companyCode || !periodKey) {
      return res.status(400).json({ success: false, message: "Missing params" });
    }

    const company = await Company.findOne({ company_code: Number(companyCode) });
    if (!company) return res.status(404).json({ success: false, message: "Company not found" });

    const data = await PayAdjustment.find({
      company_id: company._id,
      "period.periodKey": periodKey,
    }).sort({ employee_id: 1 });

    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
module.exports.getVariableComponents = async (req, res) => {
  try {
    const components = await SalaryComponent.find({ 
      variable_component: true, 
      part_of_ctc: { $ne: true } 
    }).select("name _id pay_type");

    res.status(200).json({ success: true, data: components });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports.deleteAdjustmentRow = async (req, res) => {
  try {
    const { companyCode, employeeId, componentName, periodKey } = req.body;

    const company = await Company.findOne({ company_code: Number(companyCode) });
    if (!company) return res.status(404).json({ success: false, message: "Company not found" });

    const updatedDoc = await PayAdjustment.findOneAndUpdate(
      { 
        company_id: company._id, 
        employee_id: employeeId, 
        "period.periodKey": periodKey 
      },
      { $pull: { adjustments: { component_name: componentName } } },
      { new: true }
    );

    // If the adjustments array is now empty, delete the whole document
    if (updatedDoc && updatedDoc.adjustments.length === 0) {
      await PayAdjustment.findByIdAndDelete(updatedDoc._id);
      return res.status(200).json({ success: true, message: "Record deleted completely." });
    }

    res.status(200).json({ success: true, message: "Adjustment removed.", data: updatedDoc });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};