const ExcelJS = require("exceljs");
const fs = require("fs");
const path = require("path");
const Employee = require("../models/Employee");
const SalaryComponent = require("../models/SalaryComponentModel");
const Company = require("../models/CompanyModel");

module.exports.addNewSalaryComponent = async (req, res) => {
  try {
    let {
      name,
      abbreviation,
      effective_date,
      paid_component,
      pay_type,
      taxable,
      non_taxable,
      tax_is_distributed_acros_year,
      calculation_type,
      formula_description,
      jv_code,
      map_to,
      round_of_value,
      variable_component,
      fixed_component,
      attendance_dependent,
      fbp_component,
      part_of_ctc,
      part_of_gross,
      part_of_net,
      part_of_esi,
      part_of_pf,
      part_of_pt,
      create_dependent_component,
      active,
      ffs_component,
    } = req.body;

    if (!name || !abbreviation || !calculation_type) {
      return res.status(400).json({
        message: "Name, abbreviation, and calculation type are required fields.",
        success: false,
      });
    }

    const existingComponent = await SalaryComponent.findOne({
      $or: [{ name: name }, { abbreviation: abbreviation }],
    });

    if (existingComponent) {
      return res.status(409).json({
        message: "Salary component with this name or abbreviation already exists.",
        success: false,
      });
    }

    // ⭐ THE FIX: SMART CHECKBOX LOGIC ⭐
    // If it's Part of CTC AND it's an Earning, force it to be Part of Gross!
    if (part_of_ctc === true && pay_type === "Earning") {
      part_of_gross = true;
    }

    const newSalaryComponent = new SalaryComponent({
      name,
      abbreviation,
      effective_date,
      paid_component,
      pay_type,
      taxable,
      non_taxable,
      tax_is_distributed_acros_year,
      calculation_type,
      formula_description,
      jv_code,
      map_to,
      round_of_value,
      variable_component,
      fixed_component,
      attendance_dependent,
      fbp_component,
      part_of_ctc,
      part_of_gross,
      part_of_net,
      part_of_esi,
      part_of_pf,
      part_of_pt,
      create_dependent_component,
      active,
      ffs_component,
    });

    await newSalaryComponent.save();

    res.status(201).json({
      message: "Salary component added successfully.",
      success: true,
      data: newSalaryComponent,
    });
  } catch (error) {
    console.error("Error adding salary component:", error);
    res.status(500).json({
      message: "Error adding salary component.",
      success: false,
      error: error.message,
    });
  }
};

module.exports.getAllSalaryComponents = async (req, res) => {
  try {
    const salaryComponents = await SalaryComponent.find({});

    if (!salaryComponents || salaryComponents.length === 0) {
      return res.status(404).json({
        message: "No salary components found.",
        success: false,
        data: [],
      });
    }

    res.status(200).json({
      message: "Salary components fetched successfully.",
      success: true,
      data: salaryComponents,
    });
  } catch (error) {
    console.error("Error fetching salary components:", error);
    res.status(500).json({
      message: "Error fetching salary components.",
      success: false,
      error: error.message,
    });
  }
};

module.exports.updateSalaryComponent = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const existing = await SalaryComponent.findById(id);
    if (!existing) {
      return res.status(404).json({
        message: "Salary component not found.",
        success: false,
      });
    }

    if (updateData.name || updateData.abbreviation) {
      const duplicate = await SalaryComponent.findOne({
        $or: [
          { name: updateData.name },
          { abbreviation: updateData.abbreviation },
        ],
        _id: { $ne: id },
      });

      if (duplicate) {
        return res.status(409).json({
          message: "Salary component with this name or abbreviation already exists.",
          success: false,
        });
      }
    }

    // ⭐ THE FIX: SMART CHECKBOX LOGIC FOR UPDATES ⭐
    // Determine the final pay_type and part_of_ctc by merging existing data with updateData
    const finalPayType = updateData.pay_type !== undefined ? updateData.pay_type : existing.pay_type;
    const finalPartOfCtc = updateData.part_of_ctc !== undefined ? updateData.part_of_ctc : existing.part_of_ctc;

    if (finalPartOfCtc === true && finalPayType === "Earning") {
      updateData.part_of_gross = true;
    }

    const updatedComponent = await SalaryComponent.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!updatedComponent) {
      return res.status(404).json({
        message: "Salary component not found.",
        success: false,
      });
    }

    res.status(200).json({
      message: "Salary component updated successfully.",
      success: true,
      data: updatedComponent,
    });
  } catch (error) {
    console.error("Error updating salary component:", error);
    res.status(500).json({
      message: "Error updating salary component.",
      success: false,
      error: error.message,
    });
  }
};

module.exports.deleteSalaryComponent = async (req, res) => {
  try {
    const { id } = req.params;

    const deletedComponent = await SalaryComponent.findByIdAndDelete(id);

    if (!deletedComponent) {
      return res.status(404).json({
        message: "Salary component not found.",
        success: false,
      });
    }

    res.status(200).json({
      message: "Salary component deleted successfully.",
      success: true,
      data: deletedComponent,
    });
  } catch (error) {
    console.error("Error deleting salary component:", error);
    res.status(500).json({
      message: "Error in deleting the salary component",
      success: false,
      error: error.message,
    });
  }
};