const mongoose = require("mongoose");
const Leaves = require("../models/LeavesModel");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const addLeave = async (req, res) => {
  try {
    const {
      leave_name,
      abbreviation,
      display_name,
      leave_credit_frequency,
      leave_credit_on,
      leave_credit_is_attendance_department,
      attendance_dependent_percentage,
      proration_applicable_for_new_joinees,
      leave_credit_no_of_days,
      leave_carry_forward,
      max_leave_carry_forward_days_in_year,
      is_encashable,
      max_leave_days_encashable,
      new_joinee_cut_off_rules,
      showTable,
    } = req.body;

    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;

    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required" });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found" });
    }
    console.log("employeeId ui side", employeeId);

    const employee = await Employee.findOne({
      employee_id: employeeId,
    });
    console.log("employee", employee);

    if (!employee || !employee.job_roles.includes("admin")) {
      return res.status(403).json({
        success: false,
        message: "Admin access required",
      });
    }

    // Check if leave already exists
    const existingLeave = await Leaves.findOne({
      leave_name,
      // abbreviation,
    });

    if (existingLeave) {
      return res.status(400).json({
        success: false,
        message: `Leave already exists with the name "${leave_name}"`,
      });
    }

    // Validate required fields
    if (
      !leave_name ||
      !abbreviation ||
      !display_name ||
      !leave_credit_frequency ||
      !leave_credit_on ||
      !leave_credit_no_of_days
    ) {
      return res.status(400).json({
        success: false,
        message: "All required fields must be filled",
      });
    }

    // Construct new leave object
    const newLeave = new Leaves({
      leave_name,
      abbreviation,
      display_name,
      leave_credit_frequency,
      leave_credit_on,
      leave_credit_is_attendance_department,
      attendance_dependent_percentage: leave_credit_is_attendance_department
        ? Number(attendance_dependent_percentage)
        : 0,
      proration_applicable_for_new_joinees,
      leave_credit_no_of_days: Number(leave_credit_no_of_days),
      leave_carry_forward,
      max_leave_carry_forward_days_in_year: Number(
        max_leave_carry_forward_days_in_year
      ),
      is_encashable,
      max_leave_days_encashable: Number(max_leave_days_encashable),
      new_joinee_cut_off_rules,
    });

    // Handle Monthly + showTable
    if (
      leave_credit_frequency === "Monthly" &&
      new_joinee_cut_off_rules &&
      Array.isArray(showTable) &&
      showTable.length > 0
    ) {
      for (const row of showTable) {
        if (
          typeof row.from_day !== "number" ||
          typeof row.to_day !== "number" ||
          typeof row.no_of_leaves !== "number"
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid showTable format. Expected numeric values.",
          });
        }
      }

      newLeave.showTable = showTable;
    }

    const savedLeave = await newLeave.save();

    res.status(201).json({
      success: true,
      message: "Leave added successfully",
      leave: savedLeave,
    });

    console.log("Leave added successfully", savedLeave);
  } catch (error) {
    console.error("Error adding leave:", error);
    res.status(500).json({
      success: false,
      message: "Error adding leave",
      error: error.message,
    });
  }
};

const getLeaves = async (req, res) => {
  try {
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;
    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required" });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    // const employee = await company?.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );

    const leaves = await Leaves.find();
    if (!leaves) {
      return res.status(404).json({ message: "No leaves found" });
    }
    res.status(200).json({
      success: true,
      message: "Leaves fetched successfully",
      leaves,
    });
  } catch (error) {
    console.error("Error fetching leaves:", error);
    res.status(500).json({
      success: false,
      message: "Error fetching leaves",
      error: error.message,
    });
  }
};

const deleteLeave = async (req, res) => {
  try {
    const leaveId = req.params.id;

    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;
    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required" });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    const employee = await company?.employees.find(
      (emp) => emp.employee_id === employeeId
    );
    const leaves = await Leaves.findByIdAndDelete(leaveId);
    if (!leaves) {
      return res.status(404).json({ message: "Leave not found" });
    }
    res.status(200).json({
      success: true,
      message: "Leave deleted successfully",
      leaves,
    });
    console.log("Leave deleted successfully", leaves);
  } catch (error) {
    console.error("Error adding leave:", error);

    res.status(500).json({
      success: false,
      message: "Error in deleting leave",
      error: error.message,
    });
  }
};
const editLeave = async (req, res) => {
  try {
    const leaveId = req.params.id;
    const {
      leave_name,
      abbreviation,
      display_name,
      leave_credit_frequency,
      leave_credit_on,
      leave_credit_is_attendance_department,
      proration_applicable_for_new_joinees,
      leave_credit_no_of_days,
      leave_carry_forward,
      max_leave_carry_forward_days_in_year,
      is_encashable,
      max_leave_days_encashable,
      new_joinee_cut_off_rules,
      showTable,
    } = req.body;
    console.log("body", req.body);
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;
    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required" });
    }

    const company = await Company.findOne({ company_code: companyCode });
    // const employee = company?.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
    const employee = await Employee.findOne({ employee_id: employeeId });

    if (!company || !employee?.job_roles.includes("admin")) {
      return res.status(403).json({
        success: false,
        message: "Admin access required.",
      });
    }

    const leave = await Leaves.findByIdAndUpdate(leaveId);

    if (!leave) {
      return res.status(404).json({ message: "Leave not found" });
    }

    if (
      !leave_name ||
      !abbreviation ||
      !display_name ||
      !leave_credit_frequency ||
      !leave_credit_on ||
      !leave_credit_no_of_days
      // !max_leave_carry_forward_days_in_year ||
      // !max_leave_days_encashable
    ) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    const updateData = {
      leave_name,
      abbreviation,
      display_name,
      leave_credit_frequency,
      leave_credit_on,
      leave_credit_no_of_days,
      max_leave_carry_forward_days_in_year,
      max_leave_days_encashable,
      proration_applicable_for_new_joinees,
      leave_carry_forward,
      is_encashable,
      leave_credit_is_attendance_department,
    };

    if (leave_credit_frequency === "Monthly" && new_joinee_cut_off_rules) {
      updateData.new_joinee_cut_off_rules = new_joinee_cut_off_rules;
    } else {
      updateData.new_joinee_cut_off_rules = false;
    }
    if (
      leave_credit_frequency === "Monthly" &&
      new_joinee_cut_off_rules &&
      showTable.length > 0
    ) {
      updateData.showTable = showTable;
    } else {
      updateData.showTable = [];
    }

    const updatedLeave = await Leaves.findByIdAndUpdate(leaveId, updateData, {
      new: true,
    });
    res.status(200).json({
      success: true,
      message: "Leave updated successfully",
      leave: updatedLeave,
    });
  } catch (error) {
    console.error("Error editing leave:", error);
    res.status(500).json({
      success: false,
      message: "Error editing leave",
      error: error.message,
    });
  }
};

module.exports = {
  addLeave,
  getLeaves,
  deleteLeave,
  editLeave,
};
