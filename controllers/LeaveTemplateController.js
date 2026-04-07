const LeaveTemplate = require("../models/LeaveTemplateModel");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");

const Leave = require("../models/LeavesModel");

module.exports.addLeaveTemplate = async (req, res) => {
  try {
    const { name, description, leaves } = req.body;

    if (
      !name ||
      !description ||
      !Array.isArray(leaves) ||
      leaves.length === 0
    ) {
      return res.status(400).json({
        message: "Template name and components are required.",
        success: false,
      });
    }

    // Map each leave to include the name from Leave model
    const populatedLeaves = await Promise.all(
      leaves.map(async (item) => {
        const leaveDoc = await Leave.findById(item.leave);
        if (!leaveDoc) throw new Error(`Leave not found for ID: ${item.leave}`);

        return {
          leave: item.leave,
          name: leaveDoc.leave_name, // 👈 important fix
          abbreviation: item.abbreviation,
          order: item.order,
        };
      })
    );

    const newTemplate = new LeaveTemplate({
      name,
      description,
      leaves: populatedLeaves,
    });

    await newTemplate.save();

    res.status(201).json({
      message: "Leave template created successfully",
      success: true,
      data: newTemplate,
    });
  } catch (error) {
    console.error("Error creating Leave template:", error);
    res.status(500).json({
      message: "Server error while creating template.",
      success: false,
      error: error.message,
    });
  }
};

module.exports.getAllLeaveTemplate = async (req, res) => {
  try {
    const leaveTemplate = await LeaveTemplate.find({});
    if (!LeaveTemplate || LeaveTemplate.length === 0) {
      return res.status(404).json({
        message: "No Leave template is found",
        success: false,
        data: [],
      });
    }

    res.status(200).json({
      message: "Leave Template found",
      success: true,
      data: leaveTemplate,
    });
  } catch (error) {
    console.log("Error Fetching Leave Template");
    res.status(500).json({
      message: "Error fetching Leave Templates",
      success: false,
      error: error.message,
    });
  }
};

module.exports.getLeaveTemplateByEmployeeId = async (req, res) => {
  const { employeeId } = req.params;
  console.log("employeeId", employeeId);

  const companyCode = req.cookies.companyCode;

  try {
    // const company = await Company.findOne({
    //   "employees.employee_id": employeeId,
    // });

    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Employee and companyCode cookie required.",
        data: null,
      });
    }

    // const employee = company.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
     const employee = await Employee.findOne({ employee_id: employeeId });
     console.log("employee-leavetemplate", employee);
 

    const templateId = employee?.official_details?.leave_template;
    console.log("templateId", templateId);

    if (!templateId) {
      return res.status(404).json({
        success: false,
        message: "No leave template assigned to this employee",
        data: null,
      });
    }

    // 🧠 Fetch leave template by ID
    const leaveTemplate = await LeaveTemplate.findById(templateId);

    if (!leaveTemplate) {
      return res.status(404).json({
        success: false,
        message: "Leave Template not found",
        data: null,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Leave Template fetched successfully",
      data: leaveTemplate,
    });
  } catch (error) {
    console.error("Error fetching leave template by employee:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching leave template",
      error: error.message,
    });
  }
};

module.exports.deleteLeaveTemplate = async (req, res) => {
  try {
    const { id } = req.params;

    const deletedTemplate = await LeaveTemplate.findByIdAndDelete(id);

    if (!deletedTemplate) {
      return res.status(404).json({
        message: "Leave template not found.",
        success: false,
      });
    }

    res.status(200).json({
      message: "Leave template deleted successfully.",
      success: true,
    });
  } catch (error) {
    console.error("Error deleting Leave template:", error);
    res.status(500).json({
      message: "Server error while deleting leave template.",
      success: false,
      error: error.message,
    });
  }
};

module.exports.editLeaveTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, leaves } = req.body;

    if (
      !name ||
      !description ||
      !Array.isArray(leaves) ||
      leaves.length === 0
    ) {
      return res.status(400).json({
        message: "Template name and leaves are required.",
        success: false,
      });
    }

    // Validate and populate leave details
    const populatedLeaves = await Promise.all(
      leaves.map(async (item) => {
        const leaveDoc = await Leave.findById(item.leave);
        if (!leaveDoc) {
          throw new Error(`Leave not found for ID: ${item.leave}`);
        }

        return {
          leave: item.leave,
          name: leaveDoc.leave_name,
          abbreviation: item.abbreviation || leaveDoc.abbreviation,
          order: item.order ?? 0,
        };
      })
    );

    const updatedTemplate = await LeaveTemplate.findByIdAndUpdate(
      id,
      { name, description, leaves: populatedLeaves },
      { new: true }
    );

    if (!updatedTemplate) {
      return res.status(404).json({
        message: "Leave template not found.",
        success: false,
      });
    }

    res.status(200).json({
      message: "Leave template updated successfully.",
      success: true,
      data: updatedTemplate,
    });
  } catch (error) {
    console.error("Error updating leave template:", error);
    res.status(500).json({
      message: "Server error while updating template.",
      success: false,
      error: error.message,
    });
  }
};
