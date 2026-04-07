const Policy = require("../models/PolicyModel");
const Company = require("../models/CompanyModel");
const HolidayGroup = require("../models/GeneralHolidays");
const { messaging } = require("firebase-admin");
async function addPolicy(req, res) {
  try {
    const {
      company_code,
      working_hours,
      start_punch_in_time,
      end_punch_in_time,
      on_time_hours,
      payroll_cycle,
      holiday_template,
    } = req.body;

    /* ------------------ VALIDATION ------------------ */
    if (
      company_code === undefined ||
      working_hours === undefined ||
      start_punch_in_time === undefined ||
      end_punch_in_time === undefined ||
      on_time_hours === undefined ||
      !payroll_cycle?.start_day ||
      !payroll_cycle?.end_day
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Missing required fields including payroll_cycle.start_day and payroll_cycle.end_day",
      });
    }

    const { start_day, end_day } = payroll_cycle;

    if (start_day < 1 || start_day > 31 || end_day < 1 || end_day > 31) {
      return res.status(400).json({
        success: false,
        message: "Payroll cycle days must be between 1 and 31",
      });
    }

    /* ------------------ COMPANY CHECK ------------------ */
    const company = await Company.findOne({ company_code });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found" });
    }

    /* ------------------ POLICY DUPLICATE CHECK ------------------ */
    const policyExist = await Policy.findOne({ company_code });
    if (policyExist) {
      return res
        .status(409)
        .json({ success: false, message: "Company policy already exists" });
    }

    /* ------------------ HOLIDAY TEMPLATE CHECK ------------------ */
    const holidayGroup = await HolidayGroup.findById(holiday_template);
    if (!holidayGroup) {
      return res
        .status(404)
        .json({ success: false, message: "Holiday template not found" });
    }

    /* ------------------ CREATE POLICY ------------------ */
    const newPolicy = new Policy({
      company_code,
      working_hours,
      start_punch_in_time,
      end_punch_in_time,
      on_time_hours,

      payroll_cycle: {
        start_day,
        end_day,
      },

      holiday_template,
      Holiday_groupName: holidayGroup.group_name || "",
    });

    await newPolicy.save();

    return res.status(201).json({
      success: true,
      message: "Policy created successfully",
      data: newPolicy,
    });
  } catch (error) {
    console.error("Add Policy Error:", error);
    return res.status(500).json({
      success: false,
      message: "An error occurred while creating policy",
      error: error.message,
    });
  }
}

async function showAllPolicies(req, res) {
  try {
    const data = await Policy.find()
      .populate("holiday_template", "group_name")
      .lean();

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error in getting policies",
      error: error.message,
    });
  }
}
async function getPerticularPolicy(req, res) {
  try {
    const { companyCode } = req.params;
    console.log("companyCode:", companyCode);

    if (!companyCode) {
      return res.status(400).json({
        success: false,
        message: "companyCode is required",
      });
    }

    const data = await Policy.findOne({
      company_code: Number(companyCode),
    })
      .populate("holiday_template", "group_name")
      .lean();

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Policy not found for this company",
      });
    }

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Error in getPerticularPolicy:", error);
    return res.status(500).json({
      success: false,
      message: "Error in getting Policy",
      error: error.message,
    });
  }
}

//Delete API for deleting the policy by company_code
async function deletePolicy(req, res) {
  const { companyCode } = req.params;
  // console.log("Company Code from Params:", companyCode); // Log to check if companyCode is coming correctly

  try {
    const data = await Policy.deleteOne({ company_code: companyCode });

    //   console.log("Delete result:", data);

    if (data.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "No policy found with the given company code",
      });
    }

    res.status(200).json({
      success: true,
      message: "Policy is removed after completion",
      data: data,
    });
  } catch (error) {
    console.error("Error while deleting policy:", error); // Log the error for debugging

    res.status(500).json({
      message: "Policy is not deleted",
      error: error.message,
    });
  }
}

//API to update the Policy

async function updatePolicy(req, res) {
  try {
    const { companyCode } = req.params;

    const {
      working_hours,
      start_punch_in_time,
      end_punch_in_time,
      on_time_hours,
      payroll_cycle,
      holiday_template,
    } = req.body;

    /* ---------------- VALIDATION ---------------- */
    if (
      working_hours === undefined ||
      start_punch_in_time === undefined ||
      end_punch_in_time === undefined ||
      on_time_hours === undefined ||
      !payroll_cycle?.start_day ||
      !payroll_cycle?.end_day
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Missing required fields including payroll_cycle.start_day and payroll_cycle.end_day",
      });
    }

    const { start_day, end_day } = payroll_cycle;

    if (start_day < 1 || start_day > 31 || end_day < 1 || end_day > 31) {
      return res.status(400).json({
        success: false,
        message: "Payroll cycle days must be between 1 and 31",
      });
    }

    /* ---------------- COMPANY CHECK ---------------- */
    const company = await Company.findOne({
      company_code: Number(companyCode),
    });
    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found.",
      });
    }

    /* ---------------- HOLIDAY TEMPLATE CHECK ---------------- */
    let holidayGroupName = "";
    if (holiday_template) {
      const holidayGroup = await HolidayGroup.findById(holiday_template);
      if (!holidayGroup) {
        return res.status(404).json({
          success: false,
          message: "Holiday template not found",
        });
      }
      holidayGroupName =
        holidayGroup.group_name || holidayGroup.groupName || "";
    }

    /* ---------------- UPDATE POLICY ---------------- */
    const updatedPolicy = await Policy.findOneAndUpdate(
      { company_code: Number(companyCode) },
      {
        $set: {
          working_hours,
          start_punch_in_time,
          end_punch_in_time,
          on_time_hours,

          payroll_cycle: {
            start_day,
            end_day,
          },

          holiday_template,
          Holiday_groupName: holidayGroupName,
        },
      },
      { new: true, runValidators: true },
    );

    if (!updatedPolicy) {
      return res.status(404).json({
        success: false,
        message: "No policy found with the given company code.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Policy updated successfully.",
      data: updatedPolicy,
    });
  } catch (error) {
    console.error("Error while updating policy:", error);
    return res.status(500).json({
      success: false,
      message: "Policy update failed.",
      error: error.message,
    });
  }
}

// module.exports = { updatePolicy };

module.exports = {
  addPolicy,
  deletePolicy,
  showAllPolicies,
  updatePolicy,
  getPerticularPolicy,
};
