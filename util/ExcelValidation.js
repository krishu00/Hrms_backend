  //By - Abhinav
  const EXCELJS = require("exceljs");
  const fs = require("fs");
  const path = require("path");

  async function readExcel(filePath, fileName) {
    try {
      const workbook = new EXCELJS.Workbook(); //Create new workbook
      const file = filePath + "/" + fileName;

      await workbook.xlsx.readFile(file); //Read the excel file and load it into the workbook

      let jsonData = []; //Empty array
      workbook.worksheets.forEach(function (sheet) {
        const firstRow = sheet.getRow(1);
        const firstCell = firstRow.getCell(1);

        if (firstCell.value === null || firstCell.value === undefined) {
          throw "First Column or Row is Empty";
        }

        let keys = firstRow.values; //Stores the header
        sheet.eachRow((row, rowNumber) => {
          //Traverse each row
          if (rowNumber == 1) return; // if rowNumber = 1 no further action done and row number become 2
          let values = row.values; //Stores the value of each row

          let obj = {}; //Create an empty object each time
          for (let i = 1; i < keys.length; i++) {
            // stores the key and value for each row
            obj[keys[i]] = values[i] !== undefined ? values[i] : null;
          }
          jsonData.push(obj);
        });
      });
      return jsonData;
    } catch (error) {
      console.error("Error:", error);
    }
  }
  async function validateExcelFile(filePath, fileName, ruleSet, logFilePath, companyCode) {
    try {
      const jsonData = await readExcel(filePath, fileName);
      let errorCount = 0; // To check if the log file needs to be created or not
  
      const workbook = new EXCELJS.Workbook();
      await workbook.xlsx.readFile(filePath + "/" + fileName);
      const worksheet = workbook.getWorksheet(1);
  
      const logWorkbook = new EXCELJS.Workbook(); // Log Workbook created
      const logWorksheet = logWorkbook.addWorksheet(worksheet.name); // Log worksheet with same name created
  
      // Copy the column widths
      worksheet.columns.forEach((col, index) => {
        logWorksheet.getColumn(index + 1).width = col.width;
      });
  
      // Function to normalize headers (keys)
      const normalizeHeader = (header) => header.toLowerCase().replace(/\s+/g, '_');
  
      // Function to normalize each row's keys
      const normalizeRow = (row) => {
        const normalizedRow = {};
        Object.keys(row).forEach((key) => {
          const normalizedKey = normalizeHeader(key); // Normalize the key
          normalizedRow[normalizedKey] = row[key]; // Preserve the value
        });
        return normalizedRow;
      };
  
      // Normalize headers in the log file's first row
      worksheet.getRow(1).eachCell((cell, colNumber) => {
        const logCell = logWorksheet.getCell(1, colNumber);
        logCell.value = cell.value;
        logCell.font = cell.font;
        logCell.alignment = cell.alignment;
      });
  
      // Normalize each row's keys in jsonData and perform validations
      jsonData.forEach((row, rowNumber) => {
        const normalizedRow = normalizeRow(row); // Normalize the row keys
  
        Object.keys(ruleSet).forEach((colName, colIndex) => {
          const normalizedColName = normalizeHeader(colName); // Normalize the column name
  
          const actualValue = normalizedRow[normalizedColName]; // Access normalized row values
          // console.log(`Column: ${normalizedColName}, Value: ${actualValue}`);
  
          let error = null;
  
          // Company Code validation
          if (normalizedColName === 'company_code') {
            if (typeof actualValue !== 'number') {
              error = 'Expected a valid number for Company Code';
            } 
            if (actualValue !==Number(companyCode)) {
              // console.log(typeof actualValue); // Check if it's 'number'
              // console.log(typeof companyCode); // Check if it's 'number'

              error = `The company code should be ${companyCode}`;
            }
          }
          if (normalizedColName === 'employee_type') {
            if (typeof actualValue !== 'string') {
                error = 'Expected a character value only';
            } else if (actualValue.trim().toLowerCase() !== 'in company' && actualValue.trim().toLowerCase() !== 'on field') {
                error = 'Expected value is "In Company" or "On Field"';
            }
        }
        
        
  
          // Name validation
          if (normalizedColName === 'name' && typeof actualValue !== 'string') {
            error = 'Expected characters for Name';
          }
  
          // Contact validation
          if (normalizedColName === 'contact') {
            if (typeof actualValue !== 'number' || isNaN(Number(actualValue))) {
              error = 'Expected a valid number for Contact';
            }
          }
  
          // Log any errors found
          if (error) {
            logWorksheet.getCell(rowNumber + 2, colIndex + 1).value = error; // +2 because of zero index and header row
            errorCount++;
          }
        });
      });
  
      if (errorCount !== 0) {
        // Save the error log workbook
        await logWorkbook.xlsx.writeFile(logFilePath);
        console.log(`Validation complete. Errors logged to ${logFilePath}`);
        return errorCount;
      } else {
        console.log("No Error Found");
        return errorCount;
      }
    } catch (err) {
      console.log("Error : " + err);
    }
  }
    //  to change the format of date
  function formatDateForFilename(date) {
    return date.toISOString().split("T")[0]; // YYYY-MM-DD
  }

  module.exports = {
    validateExcelFile,
    formatDateForFilename,
    readExcel
  };
