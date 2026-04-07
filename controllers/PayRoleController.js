const moment = require("moment");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const Policy = require("../models/PolicyModel");
const PayrollAttendance = require("../models/PayRoleModel");

const mongoose = require("mongoose");
const LeavesBalance = require("../models/LeavesBalanceSchema");

function getPayrollPeriod(referenceDate, startDay, endDay) {
  const ref = moment(referenceDate);

  let startDate, endDate;

  if (startDay <= endDay) {
    // Same month (1–31)
    startDate = ref.clone().startOf("month").date(startDay);
    endDate = ref.clone().startOf("month").date(endDay);
  } else {
    // Cross month (20–19, 26–25)
    if (ref.date() >= startDay) {
      startDate = ref.clone().date(startDay);
      endDate = ref.clone().add(1, "month").date(endDay);
    } else {
      startDate = ref.clone().subtract(1, "month").date(startDay);
      endDate = ref.clone().date(endDay);
    }
  }

  return {
    startDate: startDate.startOf("day").toDate(),
    endDate: endDate.endOf("day").toDate(),
    periodKey: `${startDate.format("YYYY-MM-DD")}__${endDate.format("YYYY-MM-DD")}`,
  };
}

// module.exports.addUsersPayroleCounts = async (req, res) => {
//   try {
//     const { companyCode, referenceDate, employees, freeze, freezedBy } =
//       req.body;

//     if (!companyCode || !employees?.length) {
//       return res.status(400).json({
//         success: false,
//         message: "Company code and employees data are required",
//       });
//     }

//     const company = await Company.findOne({
//       company_code: Number(companyCode),
//     });

//     if (!company) {
//       return res.status(404).json({
//         success: false,
//         message: "Company not found",
//       });
//     }

//     // 🔑 Fetch policy
//     const policy = await Policy.findOne({ company_code: Number(companyCode) });

//     if (!policy?.payroll_cycle) {
//       return res.status(400).json({
//         success: false,
//         message: "Payroll cycle not configured for this company",
//       });
//     }

//     // 🔑 Generate payroll period from policy
//     const period = getPayrollPeriod(
//       referenceDate || new Date(),
//       policy.payroll_cycle.start_day,
//       policy.payroll_cycle.end_day,
//     );

//     const results = [];

//     for (const emp of employees) {
//       const employeeDoc = await Employee.findOne({
//         company_id: company._id,
//         employee_id: emp.employee_id,
//       });

//       if (!employeeDoc) continue;

//       const existing = await PayrollAttendance.findOne({
//         company_id: company._id,
//         employee_id: emp.employee_id,
//         "period.periodKey": period.periodKey,
//       });

//       if (existing && existing.isFreeze) continue;
//       const LOP = emp.lop + emp.missPunch;
//       const payload = {
//         company_id: company._id,
//         employee_ref: employeeDoc._id,
//         employee_id: employeeDoc.employee_id,
//         employee_name: employeeDoc.employee_details.name,

//         period,

//         totalDays: emp.totalDays,
//         totalPresents: emp.totalPresents,
//         weekOffs: emp.weekOffs,
//         missPunch: emp.missPunch,
//         lop: LOP,
//         payableDays: emp.payableDays,

//         isFreeze: Boolean(freeze),
//         freezedAt: freeze ? new Date() : null,
//         freezedBy: freeze ? freezedBy : null,
//       };

//       const saved = await PayrollAttendance.findOneAndUpdate(
//         {
//           company_id: company._id,
//           employee_id: emp.employee_id,
//           "period.periodKey": period.periodKey,
//         },
//         { $set: payload },
//         { upsert: true, new: true },
//       );

//       results.push(saved);
//     }

//     return res.status(200).json({
//       success: true,
//       message: "Payroll attendance saved successfully",
//       period,
//       data: results,
//     });
//   } catch (error) {
//     console.error("Payroll save error:", error);
//     return res.status(500).json({
//       success: false,
//       message: "Internal server error",
//     });
//   }
// };

function getCurrentCalendarYear() {
  return new Date().getFullYear(); // "2026"
  // return 2027
}

module.exports.freezePayrollWithAdjustments = async (req, res) => {
  console.log("called");

  try {
    const { companyCode, referenceDate, freezedBy, employees } = req.body;

    /* -------------------------------------------------- */
    /* 1️⃣ GLOBAL VALIDATION */
    /* -------------------------------------------------- */

    if (!companyCode || !employees?.length) {
      throw new Error("Company code and employees are required");
    }

    const company = await Company.findOne({
      company_code: Number(companyCode),
    });

    if (!company) throw new Error("Company not found");

    const policy = await Policy.findOne({
      company_code: Number(companyCode),
    });

    if (!policy?.payroll_cycle) {
      throw new Error("Payroll cycle not configured");
    }

    const period = getPayrollPeriod(
      referenceDate || new Date(),
      policy.payroll_cycle.start_day,
      policy.payroll_cycle.end_day,
    );

    const financialYear = getCurrentCalendarYear();

    const results = [];

    /* -------------------------------------------------- */
    /* 2️⃣ PROCESS EACH EMPLOYEE */
    /* -------------------------------------------------- */

    for (const emp of employees) {
      const { employeeId, counts, adjustments = {} } = emp;

      if (!employeeId) throw new Error("EmployeeId missing");

      const employeeDoc = await Employee.findOne({
        company_id: company._id,
        employee_id: employeeId,
      });

      if (!employeeDoc) throw new Error(`Employee not found: ${employeeId}`);

      /* -------------------------------------------------- */
      /* ✅ A) VALIDATE COUNTS */
      /* -------------------------------------------------- */

      const {
        totalDays = 0,
        totalPresents = 0,
        weekOffs = 0,
        missPunch = 0,
        lop = 0,
      } = counts || {};

      if (
        Number(totalPresents) +
          Number(weekOffs) +
          Number(missPunch) +
          Number(lop) !==
        Number(totalDays)
      ) {
        throw new Error(`Invalid counts for ${employeeId}`);
      }

      /* -------------------------------------------------- */
      /* ✅ B) VALIDATE LEAVE BALANCES */
      /* -------------------------------------------------- */

      const balanceDoc = await LeavesBalance.findOne({
        employeeId,
        financialYear: Number(financialYear),
        isActive: true,
      });

      if (!balanceDoc)
        throw new Error(`Leave balance not found: ${employeeId}`);

      for (const [leaveName, deductAmount] of Object.entries(adjustments)) {
        const amount = Number(deductAmount);

        if (!amount || amount <= 0) continue;

        const leave = balanceDoc.leaveDetails.find(
          (l) => l.leaveTypeName?.toLowerCase() === leaveName.toLowerCase(),
        );

        if (!leave) {
          throw new Error(`${leaveName} not found for ${employeeId}`);
        }

        if (leave.closingBalance < amount) {
          throw new Error(
            `Insufficient ${leaveName} balance for ${employeeId}`,
          );
        }
      }

      /* -------------------------------------------------- */
      /* 3️⃣ EXECUTION PHASE */
      /* -------------------------------------------------- */

      /* ✅ A) DEDUCT LEAVES */
      /* ✅ A) APPLY LEAVE DEDUCTIONS */
      for (const adj of adjustments) {
        if (!adj.leaveTypeId || !adj.days) continue;

        const leaveIndex = balanceDoc.leaveDetails.findIndex(
          (l) => l.leaveTypeId.toString() === adj.leaveTypeId,
        );

        if (leaveIndex === -1) {
          throw new Error(`Invalid leaveTypeId for ${employeeId}`);
        }

        const leaveRow = balanceDoc.leaveDetails[leaveIndex];

        const newAvailed =
          Number(leaveRow.availedBalance || 0) + Number(adj.days);

        const recomputedClosing =
          Number(leaveRow.openingBalance || 0) +
          Number(leaveRow.earnedBalance || 0) -
          newAvailed;

        if (recomputedClosing < 0) {
          throw new Error(
            `Insufficient balance for ${leaveRow.leaveTypeName} (${employeeId})`,
          );
        }

        /* ✅ Update values */
        leaveRow.availedBalance = newAvailed;
        leaveRow.closingBalance = recomputedClosing;
      }

      await balanceDoc.save(); // ✅ NO SESSION

      /* ✅ B) FREEZE PAYROLL */

      const existingFreeze = await PayrollAttendance.findOne({
        company_id: company._id,
        employee_id: employeeId,
        "period.periodKey": period.periodKey,
        isFreeze: true,
      });

      if (existingFreeze) {
        throw new Error(`Payroll already frozen: ${employeeId}`);
      }
      const payload = {
        company_id: company._id,
        employee_ref: employeeDoc._id,
        employee_id: employeeId,
        employee_name: employeeDoc.employee_details.name,

        period,

        totalDays,
        totalPresents,
        weekOffs,
        missPunch,
        lop,
        totalLOP: lop + missPunch,
        payableDays: totalPresents + weekOffs,

        isFreeze: true,
        freezedAt: new Date(),
        freezedBy,
        adjustmentsApplied: adjustments || []

      };

      const saved = await PayrollAttendance.findOneAndUpdate(
        {
          company_id: company._id,
          employee_id: employeeId,
          "period.periodKey": period.periodKey,
        },
        { $set: payload },
        { upsert: true, new: true },
      );

      results.push(saved);
    }

    return res.status(200).json({
      success: true,
      message: "Payroll frozen successfully",
      period,
      data: results,
    });
  } catch (error) {
    console.error("Freeze Payroll Error:", error.message);

    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports.getAllPayroleMonthWise = async (req, res) => {
  try {
    const { companyCode, month, page = 1, search = "" } = req.query;

    const LIMIT = 20;
    const parsedPage = Number(page);

    const currentPage =
      Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

    if (!companyCode || !month) {
      return res.status(400).json({
        success: false,
        message: "companyCode and month (YYYY-MM) are required",
      });
    }

    const [year, monthNum] = month.split("-").map(Number);

    // 🔹 Fetch company
    const company = await Company.findOne({
      company_code: Number(companyCode),
    });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const searchFilter = search
      ? {
          $or: [
            { employee_id: { $regex: search, $options: "i" } },
            {
              "employee_ref.employee_details.name": {
                $regex: search,
                $options: "i",
              },
            },
          ],
        }
      : {};

    // 🔹 Fetch policy
    const policy = await Policy.findOne({
      company_code: Number(companyCode),
    });

    if (!policy?.payroll_cycle) {
      return res.status(400).json({
        success: false,
        message: "Payroll cycle not configured for this company",
      });
    }

    const { start_day, end_day } = policy.payroll_cycle;

    // ✅ CRITICAL FIX:
    // referenceDate MUST be start_day of payroll month
    const referenceDate = moment
      .utc()
      .year(year)
      .month(monthNum - 1)
      .date(start_day);

    // 🔹 Calculate payroll period
    const period = getPayrollPeriod(referenceDate, start_day, end_day);

    let records = await PayrollAttendance.find({
      company_id: company._id,
      "period.periodKey": period.periodKey,
    })
      .populate("employee_ref", "employee_id employee_details.name")
      .sort({ employee_id: 1 })
      .lean();

    if (search) {
      records = records.filter((r) => {
        const name = r.employee_ref?.employee_details?.name || "";
        const id = r.employee_id || "";

        return (
          name.toLowerCase().includes(search.toLowerCase()) ||
          id.toLowerCase().includes(search.toLowerCase())
        );
      });
    }
    const totalUsers = records.length;
    const totalPages = Math.ceil(totalUsers / LIMIT);
    const recorded = records.slice(
      (currentPage - 1) * LIMIT,
      currentPage * LIMIT,
    );

    return res.status(200).json({
      success: true,
      payrollMonth: month,
      period,
      totalEmployees: records.length,
      data: recorded,
      pagination: {
        totalUsers,
        totalPages,
        currentPage,
        limit: LIMIT,
      },
    });
  } catch (error) {
    console.error("Get payroll month-wise error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports.unfreezePayroll = async (req, res) => {
  try {
    const { companyCode, referenceDate, employeeIds } = req.body;

    if (!companyCode || !employeeIds?.length) {
      throw new Error("Company code and employeeIds are required");
    }

    const company = await Company.findOne({ company_code: Number(companyCode) });
    const policy = await Policy.findOne({ company_code: Number(companyCode) });
    const period = getPayrollPeriod(referenceDate || new Date(), policy.payroll_cycle.start_day, policy.payroll_cycle.end_day);
    const financialYear = getCurrentCalendarYear();

    let unfrozenCount = 0;

    for (const employeeId of employeeIds) {
      // 1. Find the frozen record
      const frozenRecord = await PayrollAttendance.findOne({
        company_id: company._id,
        employee_id: employeeId,
        "period.periodKey": period.periodKey,
        isFreeze: true,
      });

      if (!frozenRecord) continue;

      // 2. Refund the leaves if any were deducted
      if (frozenRecord.adjustmentsApplied && frozenRecord.adjustmentsApplied.length > 0) {
        const balanceDoc = await LeavesBalance.findOne({ 
          employeeId, 
          financialYear: Number(financialYear), 
          isActive: true 
        });

        if (balanceDoc) {
          for (const adj of frozenRecord.adjustmentsApplied) {
            const leaveRow = balanceDoc.leaveDetails.find(l => l.leaveTypeId.toString() === adj.leaveTypeId);
            if (leaveRow) {
              leaveRow.availedBalance = Number(leaveRow.availedBalance) - Number(adj.days);
              leaveRow.closingBalance = Number(leaveRow.closingBalance) + Number(adj.days);
            }
          }
          await balanceDoc.save();
        }
      }

      // 3. Delete the freeze record to completely unlock the employee
      await PayrollAttendance.findByIdAndDelete(frozenRecord._id);
      unfrozenCount++;
    }

    return res.status(200).json({
      success: true,
      message: `Successfully unfrozen ${unfrozenCount} employee(s)`,
    });

  } catch (error) {
    console.error("Unfreeze Payroll Error:", error.message);
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};