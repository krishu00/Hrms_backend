const moment = require("moment-timezone");
const Attendance = require("../models/AttendanceModel");
const Company = require("../models/CompanyModel");
const EmployeeMapping = require("../models/EmployeeMappingModel");
const Policy = require("../models/PolicyModel");

const IST = "Asia/Kolkata";
function nowUTC() {
  return new Date(); // always UTC internally
}
function hoursBetween(start, end) {
  if (!start || !end) return 0;
  const diffMs = end - start;
  return Number((diffMs / (1000 * 60 * 60)).toFixed(2));
}
function toIST(date) {
  return moment(date).tz(IST).format("YYYY-MM-DD HH:mm:ss");
}
function getISTDateKey(date = new Date()) {
  return moment(date).tz(IST).format("YYYY-MM-DD");
}
/**
 * Converts biometric log (IST components) → UTC Date
 */
function biometricISTtoUTC(logDate) {
  const y = logDate.getUTCFullYear();  
  const m = logDate.getUTCMonth();
  const d = logDate.getUTCDate();
  const h = logDate.getUTCHours();
  const min = logDate.getUTCMinutes();
  const s = logDate.getUTCSeconds();

  return moment
    .tz({ year: y, month: m, day: d, hour: h, minute: min, second: s }, IST)
    .utc()
    .toDate();
}

/**
 * ✅ FIXED VERSION — SAFE, DAY-BOUND, OLD-BEHAVIOR-COMPATIBLE
 */
// async function processAttendanceLogs(logs = []) {
//   if (!Array.isArray(logs) || logs.length === 0) return;

//   const company = await Company.findOne({});
//   if (!company) return;

//   const policy = await Policy.findOne({ company_code: company.company_code });

//   const mappings = await EmployeeMapping.find({});
//   const userMap = new Map(
//     mappings.map((m) => [String(m.userId), m.employeeId])
//   );

//   /**
//    * STEP 1: Group logs by employee + IST DATE
//    * BUT keep punches ONLY inside their IST day
//    */
//   const grouped = {};

//   for (const log of logs) {
//     const employeeId = userMap.get(String(log.UserId));
//     if (!employeeId) continue;

//     const istMoment = moment.utc(log.LogDate).tz(IST);
//     const istDateKey = istMoment.format("YYYY-MM-DD");

//     const punchUTC = biometricISTtoUTC(log.LogDate);

//     grouped[employeeId] ??= {};
//     grouped[employeeId][istDateKey] ??= [];
//     grouped[employeeId][istDateKey].push(punchUTC);
//   }

//   /**
//    * STEP 2: Process EACH employee, EACH day (OLD CODE STYLE)
//    */
//   for (const [employeeId, days] of Object.entries(grouped)) {
//     const sortedDates = Object.keys(days).sort();

//     for (const date of sortedDates) {
//       const punches = days[date].sort((a, b) => a - b);

//       const biometricPunchIn = punches[0] || null;
//       const biometricPunchOut =
//         punches.length > 1 ? punches[punches.length - 1] : null;

//       /**
//        * STEP 3: Fetch EXISTING attendance for THIS DAY ONLY
//        */
//       const existing = await Attendance.findOne({
//         employee_Id: employeeId,
//         date,
//       });

//       let finalPunchIn = existing?.punch_in_time || null;
//       let finalPunchOut = existing?.punch_out_time || null;

//       /**
//        * STEP 4: EARLIEST punch-in (same day only)
//        */
//       if (
//         biometricPunchIn &&
//         (!finalPunchIn || biometricPunchIn < finalPunchIn)
//       ) {
//         finalPunchIn = biometricPunchIn;
//       }

//       /**
//        * STEP 5: LATEST punch-out (same day only)
//        */
//       if (
//         biometricPunchOut &&
//         (!finalPunchOut || biometricPunchOut > finalPunchOut)
//       ) {
//         finalPunchOut = biometricPunchOut;
//       }

//       /**
//        * 🚨 STEP 6: HARD DAY BOUNDARY ENFORCEMENT (CRITICAL FIX)
//        */
//       if (finalPunchIn) {
//         const punchInISTDate = moment(finalPunchIn).tz(IST).format("YYYY-MM-DD");
//         if (punchInISTDate !== date) {
//           finalPunchIn = null;
//         }
//       }

//       if (finalPunchOut) {
//         const punchOutISTDate = moment(finalPunchOut).tz(IST).format("YYYY-MM-DD");
//         if (punchOutISTDate !== date) {
//           finalPunchOut = null;
//         }
//       }

//       /**
//        * STEP 7: Working hours
//        */
//       const workingHours =
//         finalPunchIn && finalPunchOut
//           ? Number(((finalPunchOut - finalPunchIn) / 36e5).toFixed(2))
//           : 0;

//       /**
//        * STEP 8: Status (policy aware)
//        */
//       let status = "Absent";

//       if (finalPunchIn && finalPunchOut) {
//         if (policy && workingHours < policy.working_hours) {
//           status = "Half Day";
//         } else {
//           status = "Present";
//         }
//       } else if (finalPunchIn) {
//         status = "Missed Punch-Out";
//       }

//       /**
//        * STEP 9: UPSERT — DAY IS ISOLATED
//        */
//       await Attendance.findOneAndUpdate(
//         { employee_Id: employeeId, date },
//         {
//           employee_Id: employeeId,
//           company_code: company.company_code,
//           date,
//           punch_in_time: finalPunchIn,
//           punch_out_time: finalPunchOut,
//           working_hours: workingHours,
//           status,
//           opened: true,
//         },
//         { upsert: true, new: true }
//       );
//     }
//   }
// }
async function processAttendanceLogs(logs = []) {
  if (!Array.isArray(logs) || logs.length === 0) return;

  const company = await Company.findOne({});
  if (!company) return;
  const policy = await Policy.findOne({ company_code: company?.company_code });
  const mappings = await EmployeeMapping.find({});
  const userMap = new Map(
    mappings.map((m) => [String(m.userId), m.employeeId])
  );

  for (const log of logs) {
    const employeeId = userMap.get(String(log.UserId));
    if (!employeeId) continue;

    // 1. Prepare the time string (UTC)
    const rawISTString = moment
      .tz(log.LogDate, IST)
      .utc()
      .format("YYYY-MM-DD HH:mm:ss");

    const openDate = moment
      .tz(log.LogDate, IST)
      .utc()
      .format("YYYY-MM-DD");

    // 2. Fetch existing attendance
    let attendance = await Attendance.findOne({
      employee_Id: employeeId,
      date: openDate,
    });

    if (!attendance) {
      // --- NEW ENTRY ---
      attendance = new Attendance({
        employee_Id: employeeId,
        company_code: company.company_code,
        date: openDate,
        punch_in_time: rawISTString,
        punch_out_time: null, // Explicitly null initially
        status: "Missed Punch Out",
        opened: true,
      });
    } else {
      // --- EXISTING ENTRY (CRON RUNS) ---
      
      // 🟢 THE FIX: Convert to timestamps for accurate comparison
      const incomingTime = new Date(rawISTString).getTime();
      const existingInTime = new Date(attendance.punch_in_time).getTime();

      // Only set punch_out if the new time is strictly LATER than punch_in
      if (incomingTime > existingInTime) {
         
         // Optional: logic to ensure we only keep the LATEST punch out
         // If there is already a punch_out, only overwrite it if new time is greater
         const existingOutTime = attendance.punch_out_time ? new Date(attendance.punch_out_time).getTime() : 0;
         
         if (incomingTime > existingOutTime) {
             attendance.punch_out_time = rawISTString;
         }
      }
      // If (incomingTime === existingInTime), we do NOTHING. 
      // punch_out_time remains null, and opened remains true.
    }

    // 3. Recalculate Working Hours 
    // This block ONLY runs if we actually successfully set a punch_out_time above
    if (attendance.punch_in_time && attendance.punch_out_time) {
      const diffMs =
        attendance.punch_out_time.getTime() -
        attendance.punch_in_time.getTime();
      const hours = Number((diffMs / 36e5).toFixed(2));
      attendance.working_hours = hours;

      if (policy) {
        if (hours >= policy.working_hours) attendance.status = "Present";
        else if (hours >= policy.working_hours / 2)
          attendance.status = "Half Day";
        else attendance.status = "Absent";
      }
      attendance.opened = true; 
    } else {
       // Ensure status remains correct if no punch out
       attendance.working_hours = 0;
       attendance.status = "Missed Punch Out";
       attendance.opened = true;
    }

    // Save back to MongoDB
    await attendance.save();
  }
}
// async function processAttendanceLogs(logs = []) {
//   if (!Array.isArray(logs) || logs.length === 0) return;

//   const company = await Company.findOne({});
//    if (!company) return;
//   const policy = await Policy.findOne({ company_code: company?.company_code });
//   const mappings = await EmployeeMapping.find({});
//   const userMap = new Map(
//     mappings.map((m) => [String(m.userId), m.employeeId])
//   );

//   for (const log of logs) {
//     //
//     const employeeId = userMap.get(String(log.UserId));
//     if (!employeeId) continue;

//     // 1. Force raw string interpretation to strip any hidden SQL timezone offsets
//     const rawISTString = moment
//       .tz(log.LogDate, IST)
//       .utc()
//       .format("YYYY-MM-DD HH:mm:ss");

//     const openDate = moment
//       .tz(log.LogDate, IST)
//       .utc()    
//       .format("YYYY-MM-DD");
//     // console.log("openDate",openDate);

//     // const rawUTCString = moment
//     //   .tz(rawISTString, IST)
//     //   .utc()
//     //   .format("YYYY-MM-DD HH:mm:ss");
//     // console.log("UTC",rawUTCString)

// // // // Step 1️⃣ Strip timezone completely (remove .000Z)
// // const naiveIST = moment(log.LogDate).format("YYYY-MM-DD HH:mm:ss");
    
// // // // Step 2️⃣ Treat it as IST clock-time and subtract offset
// // const punchUTC = moment(naiveIST, "YYYY-MM-DD HH:mm:ss")
// //   .subtract(5, "hours")
// //   .subtract(30, "minutes")
// //   .toDate();

// // console.log("naiveIST:", naiveIST);
// // console.log("punchUTC:", punchUTC);

// // Result: 2026-01-06T05:41:49.000Z

// // const istMoment = moment(log.LogDate, "YYYY-MM-DD HH:mm:ss");
// // console.log("ismovent ", istMoment)
// // // Step 2: Subtract IST offset manually
// // const punchUTC = istMoment.subtract(5, "hours").subtract(30, "minutes").toDate();

// //     console.log("punchUTC??", punchUTC);
// //     // 2. CONVERT TO UTC (e.g., 20:09 IST becomes 14:39 UTC)
// //     const openDate = moment.tz(log.LogDate, IST).utc().format("YYYY-MM-DD");
//     // console.log(datae)
//     // // 3. Determine IST Date Key (for matching the 'date' field in DB)
//     // const istMoment = moment.tz(rawISTString, IST);
//     // let attendanceDateKey = istMoment.format("YYYY-MM-DD");

//     // // 4. Midnight Shift Grace Period (Look back to yesterday if before 6 AM)
//     // if (istMoment.hour() < 6) {
//     //   const yesterdayKey = istMoment.clone().subtract(1, 'day').format("YYYY-MM-DD");
//     //   const yesterdayEntry = await Attendance.findOne({
//     //     employee_Id: employeeId,
//     //     date: yesterdayKey
//     //   });
//     //   if (yesterdayEntry) {
//     //     attendanceDateKey = yesterdayKey;
//     //   }
//     // }
   
//     // 5. Fetch/Upsert
//     let attendance = await Attendance.findOne({
//       employee_Id: employeeId,
//       date: openDate, //attendanceDateKey,  
//     });

//     // console.log("ATT.EMPID",employeeId)
//     if (!attendance ) {
//       // console.log("if condition....///n/n",employeeId)
//       // NEW ENTRY: Store Punch In as UTC
//       attendance = new Attendance({
//         employee_Id: employeeId, 
//         company_code: company.company_code,
//         date: openDate,   
//         punch_in_time: rawISTString, // This is UTC
//         status: "Missed Punch Out",
//         opened: true,
//       });
//     } else {
//       // console.log("else condition....///n/n",employeeId)
//       attendance.punch_out_time = rawISTString; //append to the list
//       // console.log("...............",attendance.punch_out_time,attendance.punch_in_time);
//       if(attendance.punch_out_time === attendance.punch_in_time)
//       {
//         // console.log("in same condition");
//         attendance.punch_out_time = null;
//         // attendance.opened = false
//       }// EXISTING ENTRY: Update logic
//       // // Update IN if this punch is earlier
//       // if (actualPunchTimeUTC < attendance.punch_in_time) {
//       //   attendance.punch_in_time = actualPunchTimeUTC;
//       // }

//       // Update OUT if this punch is later than IN
//       // AND later than any current OUT
//       // if (actualPunchTimeUTC > attendance.punch_in_time) {
//       //   if (
//       //     !attendance.punch_out_time ||
//       //     actualPunchTimeUTC > attendance.punch_out_time
//       //   ) {
//       // FORCING UTC ASSIGNMENT HERE
    
//       //   }
//       // }
//     }

//     // 6. Recalculate Working Hours using UTC objects
//     if (attendance.punch_in_time && attendance.punch_out_time) {  
//       const diffMs =
//         attendance.punch_out_time.getTime() -
//         attendance.punch_in_time.getTime();
//       const hours = Number((diffMs / 36e5).toFixed(2));
//       attendance.working_hours = hours;

//       if (policy) {
//         if (hours >= policy.working_hours) attendance.status = "Present";
//         else if (hours >= policy.working_hours / 2)
//           attendance.status = "Half Day";
//         else attendance.status = "Absent";
//       }
//       // attendance.opened = false;
//     }

//     // Save back to MongoDB
//     await attendance.save();
//   }
// }



module.exports = {
  processAttendanceLogs,
  nowUTC,   
  hoursBetween,
  toIST,
  getISTDateKey,
};

// const moment = require("moment-timezone");
// const Attendance = require("../models/AttendanceModel");
// const Employee = require("../models/Employee");
// const Company = require("../models/CompanyModel");
// const EmployeeMapping = require("../models/EmployeeMappingModel");
// const Policy = require("../models/PolicyModel");

// const IST = "Asia/Kolkata";

// function nowUTC() {
//   return new Date(); // always UTC internally
// }

// function toIST(date) {
//   return moment(date).tz(IST).format("YYYY-MM-DD HH:mm:ss");
// }

// function getISTDateKey(date = new Date()) {
//   return moment(date).tz(IST).format("YYYY-MM-DD");
// }

// function hoursBetween(start, end) {
//   if (!start || !end) return 0;
//   const diffMs = end - start;
//   return Number((diffMs / (1000 * 60 * 60)).toFixed(2));
// }

// function biometricISTtoUTC(logDate) {
//   // Extract components AS-IS (no timezone math)
//   const y = logDate.getUTCFullYear();
//   const m = logDate.getUTCMonth();
//   const d = logDate.getUTCDate();
//   const h = logDate.getUTCHours();
//   const min = logDate.getUTCMinutes();
//   const s = logDate.getUTCSeconds();

//   // Rebuild as IST time, then convert to UTC
//   return moment
//     .tz({ year: y, month: m, day: d, hour: h, minute: min, second: s }, IST)
//     .utc()
//     .toDate();
// }

// async function processAttendanceLogs(logs = []) {
//   if (!Array.isArray(logs) || logs.length === 0) return;

//   const company = await Company.findOne({});
//   if (!company) return;

//   const policy = await Policy.findOne({ company_code: company.company_code });
//   if (!policy) {
//     console.warn(`⚠️ No policy found for company ${company.company_code}`);
//   }

//   const mappings = await EmployeeMapping.find({});
//   const userMap = new Map(
//     mappings.map((m) => [String(m.userId), m.employeeId])
//   );

//   const grouped = {};

//   // 🔹 Group logs by employee + IST date
//   for (const log of logs) {
//     const employeeId = userMap.get(String(log.UserId));
//     if (!employeeId) continue;

//     const dateKey = moment.utc(log.LogDate).tz(IST).format("YYYY-MM-DD");
//     const convertedUTC = biometricISTtoUTC(log.LogDate);

//     grouped[employeeId] ??= {};
//     grouped[employeeId][dateKey] ??= [];
//     grouped[employeeId][dateKey].push(convertedUTC);
//   }

//   for (const [employeeId, days] of Object.entries(grouped)) {
//     for (const [date, punches] of Object.entries(days)) {
//       punches.sort((a, b) => a - b);

//       const biometricPunchIn = punches[0] || null;
//       const biometricPunchOut =
//         punches.length > 1 ? punches[punches.length - 1] : null;

//       const existing = await Attendance.findOne({
//         employee_Id: employeeId,
//         date,
//       });

//       let finalPunchIn = existing?.punch_in_time || null;
//       let finalPunchOut = existing?.punch_out_time || null;

//       // 🟢 Earliest punch-in wins
//       if (
//         !finalPunchIn ||
//         (biometricPunchIn && biometricPunchIn < finalPunchIn)
//       ) {
//         finalPunchIn = biometricPunchIn;
//       }

//       // 🔵 Latest punch-out wins
//       if (
//         biometricPunchOut &&
//         (!finalPunchOut || biometricPunchOut > finalPunchOut)
//       ) {
//         finalPunchOut = biometricPunchOut;
//       }

//       // ⏱️ Working hours
//       const workingHours =
//         finalPunchIn && finalPunchOut
//           ? Number(((finalPunchOut - finalPunchIn) / 36e5).toFixed(2))
//           : existing?.working_hours || 0;

//       // 📌 Status: respect policy
//       let status = existing?.status || "Absent";
//       if (finalPunchIn && finalPunchOut && policy) {
//         status = workingHours >= policy.working_hours ? "Present" : "Half Day";
//       } else if (finalPunchIn) {
//         status = "Missed Punch-Out";
//       }

//       await Attendance.findOneAndUpdate(
//         { employee_Id: employeeId, date },
//         {
//           employee_Id: employeeId,
//           company_code: company.company_code,
//           date,
//           punch_in_time: finalPunchIn,
//           punch_out_time: finalPunchOut,
//           working_hours: workingHours,
//           status,
//           opened: true,
//         },
//         { upsert: true, new: true }
//       );
//     }
//   }
// }

// module.exports = {
//   nowUTC,
//   toIST,
//   getISTDateKey,
//   hoursBetween,
//   processAttendanceLogs,
// };
