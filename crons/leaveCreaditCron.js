const cron = require("node-cron");
const moment = require("moment");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const Leaves = require("../models/LeavesModel");
const LeaveBalance = require("../models/LeavesBalanceSchema");
const LeaveTemplate = require("../models/LeaveTemplateModel");
const { getMonthlyAttendancePercentage } = require("../util/AttendanceUtils");

function getFinancialYear(date) {
  const month = date.month() + 1;
  const year = date.year();
  return month >= 4 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

// cron.schedule("* * * * *", async () => {
function getCurrentCalendarYear() {
  return new Date().getFullYear(); // "2026"
  // return 2027
}
// cron.schedule("* * * * *", async () => {    
// cron.schedule("0 10 * * *", async () => {
//   console.log("⏰ Running leave crediting cron job 10 am everyday ...");

//   try {
//     const today = moment();
//     const currentMonth = today.month() + 1;
//     const currentYear = today.year();
//     const financialYear = getFinancialYear(today);

//     // Determine if it's the 1st or last day of the month
//     const isFirstDay = today.date() === 1;
//     const isLastDay = today.clone().add(1, "day").date() === 1;

//     const companies = await Company.find({});

//     for (const company of companies) {
//     //   for (const employee of company.employees) {
//           const employees = await Employee.find({});
//       for (const employee of employees) {
//         const joiningDate = moment(employee.joining_date);
//         const joinedThisMonth =
//           joiningDate.isValid() &&
//           joiningDate.month() + 1 === currentMonth &&
//           joiningDate.year() === currentYear;

//         const templateId = employee?.official_details?.leave_template;
//         if (!templateId) {
//           console.warn(`⚠️ No leave template for ${employee.employee_id}`);
//           continue;
//         }

//         const leaveTemplate = await LeaveTemplate.findById(templateId).populate(
//           "leaves.leave"
//         );
//         if (
//           !leaveTemplate ||
//           !leaveTemplate.leaves ||
//           leaveTemplate.leaves.length === 0
//         ) {
//           console.warn(
//             `❌ Invalid or empty leave template for ${employee.employee_id}`
//           );
//           continue;
//         }
//         console.log(
//           "Assigned leaves:",
//           leaveTemplate.leaves.map((l) => l.leave?.leave_name)
//         );

//         const leaveDetailsToUpdate = [];

//         for (const assigned of leaveTemplate.leaves) {
//           const leaveType = assigned.leave;
//           if (!leaveType) continue;

//           const frequency = leaveType.leave_credit_frequency;
//           const creditOn = leaveType.leave_credit_on;

//           const shouldCredit =
//             (frequency === "Monthly" &&
//               ((creditOn === "First Day" && isFirstDay) ||
//                 (creditOn === "Last Day" && isLastDay))) ||
//             (frequency === "Yearly" &&
//               today.month() === 0 &&
//               ((creditOn === "First Day" && isFirstDay) ||
//                 (creditOn === "Last Day" && isLastDay)));

//           if (!shouldCredit) continue;

//           let creditLeaves = leaveType.leave_credit_no_of_days || 0;

//           // Check attendance-based rule
//           if (leaveType.leave_credit_is_attendance_department) {
//             const attendance = await getMonthlyAttendancePercentage(
//               employee.employee_id,
//               currentMonth,
//               currentYear
//             );
//             if (
//               attendance.attendancePercentage <
//               leaveType.attendance_dependent_percentage
//             ) {
//               console.log(
//                 `❌ ${employee.employee_id} skipped due to low attendance (${attendance.attendancePercentage}%)`
//               );
//               continue;
//             }
//           }
//           console.log(`➡️  Checking credit for ${leaveType.abbreviation}...`);
//           console.log(`     Frequency: ${leaveType.leave_credit_frequency}`);
//           console.log(`     Credit condition met? ${shouldCredit}`);

//           // New joinee rules
//           if (leaveType.new_joinee_cut_off_rules && joinedThisMonth) {
//             const joinDay = joiningDate.date();
//             const rule = leaveType.showTable?.find(
//               (r) => joinDay >= r.from_day && joinDay <= r.to_day
//             );
//             creditLeaves = rule ? rule.no_of_leaves : 0;
//           }

//           if (creditLeaves <= 0) continue;

//           leaveDetailsToUpdate.push({
//             leaveTypeId: leaveType._id,
//             leaveTypeName: leaveType.leave_name,
//             creditLeaves,
//           });

//           console.log(
//             `✅ ${employee.employee_id}: Credited ${creditLeaves} for ${leaveType.abbreviation}`
//           );
//         }

//         if (leaveDetailsToUpdate.length === 0) continue;

//         // Find or create leave balance record
//         const existingBalance = await LeaveBalance.findOne({
//           employeeId: employee.employee_id,
//           financialYear,
//         });

//         let updatedLeaveDetails = existingBalance
//           ? [...existingBalance.leaveDetails]
//           : [];

//         for (const update of leaveDetailsToUpdate) {
//           const idx = updatedLeaveDetails.findIndex(
//             (d) => d.leaveTypeId.toString() === update.leaveTypeId.toString()
//           );

//           if (idx > -1) {
//             updatedLeaveDetails[idx].earnedBalance += update.creditLeaves;
//             updatedLeaveDetails[idx].closingBalance =
//               updatedLeaveDetails[idx].openingBalance +
//               updatedLeaveDetails[idx].earnedBalance -
//               updatedLeaveDetails[idx].availedBalance -
//               updatedLeaveDetails[idx].encashedBalance;
//           } else {
//             updatedLeaveDetails.push({
//               leaveTypeId: update.leaveTypeId,
//               leaveTypeName: update.leaveTypeName,
//               openingBalance: 0,
//               earnedBalance: update.creditLeaves,
//               availedBalance: 0,
//               encashedBalance: 0,
//               closingBalance: update.creditLeaves,
//             });
//           }
//         }

//         await LeaveBalance.updateOne(
//           { employeeId: employee.employee_id, financialYear },
//           {
//             $set: {
//               leaveDetails: updatedLeaveDetails,
//               updatedAt: new Date(),
//             },
//             $setOnInsert: {
//               createdAt: new Date(),
//             },
//           },
//           { upsert: true }
//         );
//       }
//     }

//     console.log("✅ Leave crediting completed.");
//   } catch (err) {
//     console.error("❌ Error in leave crediting cron:", err);
//   }
// });
 cron.schedule("0 10 * * *", async () => {
   //cron.schedule("*/1 * * * *", async () => {
  console.log("⏰ Running leave crediting cron job 10 am everyday ...");

  try {
    const today = moment();
    const currentMonth = today.month() + 1;
    const currentYear = today.year();
    // const financialYear = getFinancialYear(today);
    const financialYear = today.year();

    const isFirstDay = today.date() === 1;
    const isLastDay = today.clone().add(1, "day").date() === 1;

    const companies = await Company.find({});
    console.log(
      "Fetched companies:",
      companies.map((c) => c._id),
    );

    for (const company of companies) {
      // OLD: for (const employee of company.employees) {
      // ✅ NEW: Fetch employees directly from Employee collection
      const employees = await Employee.find({ company_id: company._id });
      for (const employee of employees) {
        const joiningDate = moment(employee.joining_date);
        const joinedThisMonth =
          joiningDate.isValid() &&
          joiningDate.month() + 1 === currentMonth &&
          joiningDate.year() === currentYear;

        const templateId = employee?.official_details?.leave_template;
        if (!templateId) {
          console.warn(`⚠️ No leave template for ${employee.employee_id}`);
          continue;
        }

        const leaveTemplate =
          await LeaveTemplate.findById(templateId).populate("leaves.leave");

        if (
          !leaveTemplate ||
          !leaveTemplate.leaves ||
          leaveTemplate.leaves.length === 0
        ) {
          console.warn(
            `❌ Invalid or empty leave template for ${employee.employee_id}`,
          );
          continue;
        }

        console.log(
          "Assigned leaves:",
          leaveTemplate.leaves.map((l) => l.leave?.leave_name),
        );

        const leaveDetailsToUpdate = [];

        for (const assigned of leaveTemplate.leaves) {
          const leaveType = assigned.leave;
          if (!leaveType) continue;

          const frequency = leaveType.leave_credit_frequency;
          const creditOn = leaveType.leave_credit_on;

          const shouldCredit =
            (frequency === "Monthly" &&
              ((creditOn === "First Day" && isFirstDay) ||
                (creditOn === "Last Day" && isLastDay))) ||
            (frequency === "Yearly" &&
              today.month() === 0 &&
              ((creditOn === "First Day" && isFirstDay) ||
                (creditOn === "Last Day" && isLastDay)));

          if (!shouldCredit) continue;

          let creditLeaves = leaveType.leave_credit_no_of_days || 0;

          if (leaveType.leave_credit_is_attendance_department) {
            const attendance = await getMonthlyAttendancePercentage(
              employee.employee_id,
              currentMonth,
              currentYear,
            );
            if (
              attendance.attendancePercentage <
              leaveType.attendance_dependent_percentage
            ) {
              console.log(
                `❌ ${employee.employee_id} skipped due to low attendance (${attendance.attendancePercentage}%)`,
              );
              continue;
            }
          }

          console.log(`➡️  Checking credit for ${leaveType.abbreviation}...`);
          console.log(`     Frequency: ${leaveType.leave_credit_frequency}`);
          console.log(`     Credit condition met? ${shouldCredit}`);

          if (leaveType.new_joinee_cut_off_rules && joinedThisMonth) {
            const joinDay = joiningDate.date();
            const rule = leaveType.showTable?.find(
              (r) => joinDay >= r.from_day && joinDay <= r.to_day,
            );
            creditLeaves = rule ? rule.no_of_leaves : 0;
          }

          if (creditLeaves <= 0) continue;

          leaveDetailsToUpdate.push({
            leaveTypeId: leaveType._id,
            leaveTypeName: leaveType.leave_name,
            creditLeaves,
          });

          console.log(
            `✅ ${employee.employee_id}: Credited ${creditLeaves} for ${leaveType.abbreviation}`,
          );
        }

        if (leaveDetailsToUpdate.length === 0) continue;

        const existingBalance = await LeaveBalance.findOne({
          employeeId: employee.employee_id,
          financialYear,
          isActive: true,
        });

        let updatedLeaveDetails = existingBalance
          ? [...existingBalance.leaveDetails]
          : [];

        for (const update of leaveDetailsToUpdate) {
          const idx = updatedLeaveDetails.findIndex(
            (d) => d.leaveTypeId.toString() === update.leaveTypeId.toString(),
          );

          if (idx > -1) {
            updatedLeaveDetails[idx].earnedBalance += update.creditLeaves;
            updatedLeaveDetails[idx].closingBalance =
              updatedLeaveDetails[idx].openingBalance +
              updatedLeaveDetails[idx].earnedBalance -
              updatedLeaveDetails[idx].availedBalance -
              updatedLeaveDetails[idx].encashedBalance;
          } else {
            updatedLeaveDetails.push({
              leaveTypeId: update.leaveTypeId,
              leaveTypeName: update.leaveTypeName,
              openingBalance: 0,
              earnedBalance: update.creditLeaves,
              availedBalance: 0,
              encashedBalance: 0,
              closingBalance: update.creditLeaves,
            });
          }
        }

        await LeaveBalance.updateOne(
          { employeeId: employee.employee_id, financialYear , isActive: true},
          {
            $set: {
              leaveDetails: updatedLeaveDetails,
              updatedAt: new Date(),
            },
            $setOnInsert: {
              createdAt: new Date(),
            },
          },
          { upsert: true },
        );
      }
    }

    console.log("✅ Leave crediting completed.");
  } catch (err) {
    console.error("❌ Error in leave crediting cron:", err);
  }
});
