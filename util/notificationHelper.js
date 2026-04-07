// utils/notificationHelper.js
const UserToken = require("../models/UserTokenModel");
const { sendMailToUser } = require("./SendMail");
const { sendFCMNotification } = require("./sendFCMNotification");
const Employee = require("../models/Employee");

async function sendRequestNotification({
  requestType,
  employee,
  reportingManagerId,
  reportingManagerName,
  company,
  newRequest,
  encrypt_id,
  mailSubject, // e.g. "Leave Request"
  fcmTitle, // e.g. "New Leave Request"
  fcmBody, // e.g. `${employee.employee_details.name} applied for leave`
}) {
  try {
    console.log("📧 Fetching reporting manager email from Employee model...");

    // ✅ Step 1: Find reporting manager details
    const managerData = await Employee.findOne({
      employee_id: reportingManagerId,
      company_id: company._id,
    }).select("employee_details.email employee_details.name");

    if (!managerData) {
      console.warn(
        "⚠️ Reporting Manager not found for ID:",
        reportingManagerId
      );
    }

    const managerEmail = managerData?.employee_details?.email;
    console.log("👨‍💼 Reporting Manager Email:", managerEmail);

    // ✅ Step 2: Send Email Notification
    if (!managerEmail) {
      console.error("❌ No recipient email found — skipping email send.");
    } else {
      await sendMailToUser(
        {
          request_type: mailSubject,
          requested_by: `${employee.employee_details.name} (${employee.employee_id})`,
          requested_to: `${reportingManagerName} (${reportingManagerId})`,
          requested_on: new Date(),
          reciever_email_id: managerEmail, // ✅ Corrected
          request_data: newRequest,
          request_link: `${process.env.CLIENT_URL}/${encrypt_id}`,
          logo_url: company.logo_url,
        },
        "request"
      );
      console.log("📨 Email notification sent successfully!");
    }

    // ✅ Step 3: Send Push Notification (FCM)
    const managerTokens = await UserToken.find({
      userId: reportingManagerId,
    }).select("token -_id");

    const tokenList = managerTokens.map((t) => t.token);

    if (tokenList.length > 0) {
      await sendFCMNotification({
        tokens: tokenList,
        title: fcmTitle,
        body: fcmBody,
        data: {
          type: "new_request",
          requestId: newRequest._id.toString(),
          approverId: reportingManagerId,
          targetScreen: "RequestScreen",
        },
      });
      console.log("📲 FCM push notification sent!");
    } else {
      console.warn("⚠️ No FCM tokens found for manager:", reportingManagerId);
    }
  } catch (error) {
    console.error("❌ Error in sendRequestNotification:", error);
  }
}

module.exports = { sendRequestNotification };

// // utils/notificationHelper.js
// const UserToken = require("../models/UserTokenModel");
// const { sendMailToUser } = require("./SendMail");
// const { sendFCMNotification } = require("./sendFCMNotification");

// async function sendRequestNotification({
//   requestType,
//   employee,
//   reportingManagerId,
//   reportingManagerName,
//   company,
//   newRequest,
//   encrypt_id,
//   mailSubject, // e.g. "Leave Request", "WFH Request"
//   fcmTitle,    // e.g. "New Leave Request"
//   fcmBody,     // e.g. `${employee.employee_details.name} applied for leave`
// }) {
//   try {
//     // Step 1: Send Email
//     await sendMailToUser(
//       {
//         request_type: mailSubject,
//         requested_by: `${employee.employee_details.name} (${employee.employee_id})`,
//         requested_to: `${reportingManagerName} (${reportingManagerId})`,
//         requested_on: new Date(),
//         reciever_email_id: company.employees.find(
//           (emp) => emp.employee_id === reportingManagerId
//         )?.employee_details.email,
//         request_data: newRequest,
//         request_link: `${process.env.CLIENT_URL}/${encrypt_id}`,
//         logo_url: company.logo_url,
//       },
//       "request"
//     );

//     // Step 2: Send Push Notification (FCM)
//     const managerTokens = await UserToken.find({
//       userId: reportingManagerId,
//     }).select("token -_id");

//     const tokenList = managerTokens.map((t) => t.token);

//     if (tokenList.length > 0) {
//       await sendFCMNotification({
//         tokens: tokenList,
//         title: fcmTitle,
//         body: fcmBody,
//         data: {
//           type: "new_request",
//           requestId: newRequest._id.toString(),
//           approverId: reportingManagerId,
//           targetScreen: "RequestScreen", // 👈 used in app navigation
//         },
//       });
//     }
//   } catch (error) {
//     console.error("❌ Error in sendRequestNotification:", error);
//   }
// }

// module.exports = { sendRequestNotification };
