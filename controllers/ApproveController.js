const Request = require("../models/RequestModel");
const EmployeeIdToNameMapping = require("../models/EmployeeIdToNameMapping");
const { encrypt, decrypt } = require("../util/EncryptDecrypt");
const { sendMailToUser } = require("../util/SendMail");
const Company = require("../models/CompanyModel");
// const Employee = require("../models/Employee");
const LeavesBalance = require("../models/LeavesBalanceSchema");
const AcceptedRequest = require("../models/AcceptedRequest");
const Attendance = require("../models/AttendanceModel");
const Leave = require("../models/LeavesModel");
function getCurrentFinancialYear() {
  // const now = new Date();
  // const year = now.getFullYear();
  // const startYear = now.getMonth() >= 3 ? year : year - 1;
  // const endYear = startYear + 1;
  // return `${startYear}-${endYear}`;
  return new Date().getFullYear(); // "2026"
}
module.exports.approveOrReject = async (req, res) => {
  try {
    const { id } = req.params;
    const logedInUser = req.cookies.employee_id;

    const decrypt_id = await decrypt(id);
    const [requestId, level] = decrypt_id.split("_");

    const { action, remarks_message } = req.body;

    if (!logedInUser) {
      return res.status(401).json({
        success: false,
        message: "User not authenticated",
      });
    }
    const request = await Request.findById(requestId);
    if (!request)
      return res.status(404).json({ message: "Request not found." });

    if (request.completed_or_not || request.current_level != level) {
      return res.status(403).json({
        message: "Unauthorized or already completed request.",
      });
    }

    const employeeData = await EmployeeIdToNameMapping.findOne({
      employee_id: request.requestor_id,
    }).lean();

    let companyData = null;
    if (employeeData?.companyCode) {
      companyData = await Company.findOne({
        company_code: employeeData.companyCode,
      });
    }

    const encrypt_id = await encrypt(request._id.toString());

    const accepted_array = request.accepted_array || [];
    const rejected_array = request.rejected_array || [];
    const approvers = request.list_of_approvers || [];
    const currentApprover = approvers[accepted_array.length];

    if (logedInUser === request.requestor_id) {
      return res.status(403).json({
        success: false,
        message: "You cannot take action on your own request.",
      });
    }

    // Only assigned approver can approve/reject
    if (logedInUser !== currentApprover?.employee_id) {
      return res.status(403).json({
        success: false,
        message:
          "Unauthorized: Only the assigned manager can take action on this request.",
      });
    }
    const requestType = request.request_type; // IMPORTANT: keep original case for checks
    const leaveTypeKey = (request.leave_type || requestType)?.toLowerCase();

    const pendingFieldMap = {
      "annual leave": {
        pending: "balance_including_pending_leaves_Al",
        approved: "balance_excluding_pending_leaves_AL",
      },
      "sick leave": {
        pending: "balance_including_pending_leaves_SL",
        approved: "balance_excluding_pending_leaves_SL",
      },
      "maternity leave": {
        pending: "balance_including_pending_leaves_ML",
        approved: "balance_excluding_pending_leaves_ML",
      },
      compoff: {
        pending: "balance_including_pending_leaves_CO",
        approved: "balance_excluding_pending_leaves_CO",
      },
    };

    // ✅ FIX: Consumption request includes normal leaves + CompOff claim
    const isLeaveConsumptionRequest =
      !!request.leave_type || requestType === "CompOff";

    // ✅ Credit request for earning CompOff
    const isCreditRequest = requestType === "apply_CompOff";

    const financialYear = getCurrentFinancialYear();

    // =========================================================
    // APPROVE
    // =========================================================
    if (action === "approve") {
      const isFinalApproval = accepted_array.length + 1 === approvers.length;

      // Push approval entry always
      accepted_array.push({
        approver_name: currentApprover?.name,
        approver_id: currentApprover?.employee_id,
        action_date: new Date(),
        remarks: remarks_message,
      });

      // -------------------------
      // FINAL APPROVAL
      // -------------------------
      if (isFinalApproval) {
        // ✅ 1) Leave Consumption (AL/SL/ML/CO claim)
        if (isLeaveConsumptionRequest) {
          const consumptionFields = pendingFieldMap[leaveTypeKey];

          if (!consumptionFields) {
            console.log("⚠️ leaveTypeKey not in map:", leaveTypeKey);
          } else {
            const leaveBalanceDoc = await LeavesBalance.findOne({
              employeeId: request.requestor_id,
              financialYear,
              isActive: true,
            });

            if (leaveBalanceDoc) {
              const matchedLeave = leaveBalanceDoc.leaveDetails.find(
                (lt) => (lt.leaveTypeName || "").toLowerCase() === leaveTypeKey,
              );

              if (!matchedLeave) {
                console.log("⚠️ leaveDetails not matched for:", leaveTypeKey);
              } else {
                const days = Number(request.number_of_days || 0);

                // ✅ Update Availed / Closing
                matchedLeave.availedBalance += days;
                matchedLeave.closingBalance =
                  matchedLeave.openingBalance +
                  matchedLeave.earnedBalance -
                  matchedLeave.availedBalance -
                  matchedLeave.encashedBalance;

                // ✅ Move pending -> approved
                if (leaveBalanceDoc[consumptionFields.pending] !== undefined) {
                  leaveBalanceDoc[consumptionFields.pending] = Math.max(
                    0,
                    leaveBalanceDoc[consumptionFields.pending] - days,
                  );
                }

                if (leaveBalanceDoc[consumptionFields.approved] !== undefined) {
                  leaveBalanceDoc[consumptionFields.approved] += days;
                }

                leaveBalanceDoc.updatedAt = new Date();
                await leaveBalanceDoc.save();

                console.log(
                  `✅ Approved: ${leaveTypeKey} pending->approved (${days})`,
                );
              }
            }
          }
        }

        // ✅ 2) CompOff Credit Approval (apply_CompOff)
        if (isCreditRequest) {
          let leaveBalanceDoc = await LeavesBalance.findOne({
            employeeId: request.requestor_id,
            financialYear,
            isActive: true,
          });

          if (!leaveBalanceDoc) {
            leaveBalanceDoc = await LeavesBalance.create({
              employeeId: request.requestor_id,
              financialYear,
              isActive: true,
              leaveDetails: [],
            });
          }

          let compOffLeave = leaveBalanceDoc.leaveDetails.find(
            (leave) => (leave.leaveTypeName || "").toLowerCase() === "compoff",
          );

          if (!compOffLeave) {
            const compOffType = await Leave.findOne({ leave_name: "CompOff" });

            if (compOffType) {
              leaveBalanceDoc.leaveDetails.push({
                leaveTypeId: compOffType._id,
                leaveTypeName: compOffType.leave_name,
                openingBalance: 0,
                availedBalance: 0,
                earnedBalance: 0,
                encashedBalance: 0,
                closingBalance: 0,
                compOffSourceRequests: [],
              });

              compOffLeave =
                leaveBalanceDoc.leaveDetails[
                  leaveBalanceDoc.leaveDetails.length - 1
                ];
            }
          }

          if (compOffLeave) {
            const earned = Number(request.number_of_days || 0);

            if (earned > 0) {
              compOffLeave.earnedBalance += earned;

              compOffLeave.compOffSourceRequests =
                compOffLeave.compOffSourceRequests || [];

              if (
                !compOffLeave.compOffSourceRequests.some((rid) =>
                  rid.equals(request._id),
                )
              ) {
                compOffLeave.compOffSourceRequests.push(request._id);
              }

              compOffLeave.closingBalance =
                compOffLeave.openingBalance +
                compOffLeave.earnedBalance -
                compOffLeave.availedBalance -
                compOffLeave.encashedBalance;

              leaveBalanceDoc.updatedAt = new Date();
              await leaveBalanceDoc.save();

              console.log(`✅ CompOff credited +${earned}`);
            }
          }
        }

        // ✅ Mark request completed
        Object.assign(request, {
          accepted_array,
          completed_or_not: true,
          isApproved: true,
        });

        await request.save();

        // ✅ Send mail
        await sendMailToUser(
          {
            request_type: `${request.request_type} Request`,
            response: "approved",
            requested_by: `${employeeData?.name} (${request.requestor_id})`,
            requested_to: `${currentApprover?.name} (${currentApprover?.employee_id})`,
            requested_on: request.raised_on,
            action_date: new Date(),
            remarks: remarks_message,
            reciever_email_id: employeeData?.email,
            logo_url: companyData?.logo_url,
          },
          "response",
        );

        return res.status(201).json({
          success: true,
          message: "Request approved successfully",
        });
      }

      // -------------------------
      // INTERMEDIATE APPROVAL
      // -------------------------
      const nextApprover = approvers[accepted_array.length];

      Object.assign(request, {
        accepted_array,
        current_level: request.current_level + 1,
        current_approver_id: nextApprover
          ? nextApprover.employee_id.trim()
          : null,
        completed_or_not: !nextApprover,
      });

      await request.save();

      if (nextApprover) {
        await sendMailToUser(
          {
            request_type: `${request.request_type} Request`,
            requested_by: `${employeeData?.name} (${request.requestor_id})`,
            requested_to: `${nextApprover.name} (${nextApprover.employee_id})`,
            requested_on: new Date(),
            approver_email_id: nextApprover.email_id,
            request_data: request,
            request_link: `${process.env.CLIENT_URL}/${encrypt_id}`,
            reciever_email_id: nextApprover.email_id,
            logo_url: companyData?.logo_url,
          },
          "request",
        );
      }

      return res.status(201).json({
        success: true,
        message: "Request approved (moved to next level)",
      });
    }

    // =========================================================
    // REJECT
    // =========================================================
    if (action === "reject") {
      const consumptionFields = pendingFieldMap[leaveTypeKey];

      if (isLeaveConsumptionRequest && consumptionFields) {
        const leaveBalanceDoc = await LeavesBalance.findOne({
          employeeId: request.requestor_id,
          financialYear,
          isActive: true,
        });

        if (leaveBalanceDoc) {
          const matchedLeave = leaveBalanceDoc.leaveDetails.find(
            (lt) => (lt.leaveTypeName || "").toLowerCase() === leaveTypeKey,
          );

          if (matchedLeave) {
            const days = Number(request.number_of_days || 0);

            // ✅ Revert pending
            leaveBalanceDoc[consumptionFields.pending] = Math.max(
              0,
              leaveBalanceDoc[consumptionFields.pending] - days,
            );

            // ✅ Restore closing
            matchedLeave.closingBalance += days;

            leaveBalanceDoc.updatedAt = new Date();
            await leaveBalanceDoc.save();

            console.log(
              `❌ Rejected ${leaveTypeKey} reverted pending + closing`,
            );
          }
        }
      }

      rejected_array.push({
        approver_name: currentApprover?.name,
        approver_id: currentApprover?.employee_id,
        action_date: new Date(),
        remarks: remarks_message,
      });

      Object.assign(request, {
        rejected_array,
        completed_or_not: true,
        isApproved: false,
      });

      await request.save();

      await sendMailToUser(
        {
          request_type: `${request.request_type} Request`,
          response: "rejected",
          requested_by: `${employeeData?.name} (${request.requestor_id})`,
          requested_to: `${currentApprover?.name} (${currentApprover?.employee_id})`,
          requested_on: request.raised_on,
          action_date: new Date(),
          remarks: remarks_message,
          reciever_email_id: employeeData?.email,
          logo_url: companyData?.logo_url,
        },
        "response",
      );

      return res.status(201).json({
        success: true,
        message: "Request rejected successfully",
      });
    }

    return res.status(400).json({
      success: false,
      message: "Invalid action. Use approve/reject.",
    });
  } catch (error) {
    console.error("❌ Error in approveOrReject:", error);
    return res.status(500).json({
      message: "Error while approving/rejecting request",
      error: error.message,
    });
  }
};

module.exports.approveOrRejectByToken = async (req, res) => {
  try {
    const { token } = req.params;

    // 🔐 Step 1: Decrypt token
    const decrypted = await decrypt(token);
    const [requestId, level] = decrypted.split("_");

    const request = await Request.findById(requestId);
    if (!request) {
      return res.status(404).json({ message: "Invalid request link" });
    }

    // 🔒 Step 2: Single-use check
    if (request.isTokenConsumed) {
      return res.status(403).json({
        message: "This request link has already been used",
      });
    }

    // 🔒 Step 3: Level validation
    if (Number(level) !== request.current_level) {
      return res.status(403).json({
        message: "Approval level mismatch",
      });
    }

    // 🔒 Step 4: Completion check
    if (request.completed_or_not) {
      return res.status(403).json({
        message: "Request already completed",
      });
    }

    // 🔁 Step 5: Forward request to existing controller
    req.params.id = token; // reuse same encrypted id
    await module.exports.approveOrReject(req, res);

    // 🔐 Step 6: Consume token AFTER success
    request.isTokenConsumed = true;
    await request.save();
  } catch (error) {
    console.error("❌ Token approval error:", error);
    return res.status(400).json({
      message: "Invalid or corrupted approval link",
    });
  }
};

module.exports.revoke = async (req, res, next) => {
  try {
    // action taker
    const revoke_request_by = req.cookies.employee_id;

    // decrypting hash link
    const { id } = req.params;
    const decrypt_id = await decrypt(id);

    const obj_id = decrypt_id.split("_");
    console.log(obj_id);

    const request = await Request.findById(obj_id[0]);
    console.log(request);

    let accepted_array = request.accepted_array;
    let rejected_array = request.rejected_array;
    const list_of_approvers = request.list_of_approvers;

    // finding level at which request is being revoked - if request at current level was rejected then same level index will be used otherwise if it was accepted then we will use previous level by minus 1
    const revoke_index =
      rejected_array.length > 0
        ? request.current_level
        : request.current_level - 1;

    // in case of request already closed
    if (request.completed_or_not && rejected_array.length == 0) {
      return res.status(500).json({
        message: "Request is already closed. Can't revoke this request.",
      });
    }
    // in case request is at final stage
    else if (request.current_level === list_of_approvers.length) {
      return res.status(500).json({
        message: "Request is at final stage. Can't revoke this request.",
      });
    }
    // to make ensure that only the previous level person wrt current level can revoke only
    else if (revoke_index != obj_id[1]) {
      return res.status(500).json({
        message: "You can't revoke this request.",
      });
    } else {
      let request_type_heading_placeholder;

      if (request.request_type === "Leave") {
        request_type_heading_placeholder = "Leave Request";
      } else if (request.request_type === "WFH") {
        request_type_heading_placeholder = "WFH Request";
      } else if (request.request_type === "New Asset") {
        request_type_heading_placeholder = "New Asset Request";
      } else if (request.request_type === "Asset Repair") {
        request_type_heading_placeholder = "Repair Asset Request";
      } else if (request.request_type === "HR") {
        request_type_heading_placeholder = "New HR Request";
      }

      // fetch name from emp id
      const employee_data = await EmployeeIdToNameMapping.findOne({
        employee_id: request.requestor_id,
      });
      console.log("employee data: " + employee_data);

      const currentEmployeeCompany = Company.findOne({
        companyCode: employee_data.companyCode,
      });

      // const current_approver_data = await EmployeeIdToNameMapping.findOne({
      //   employee_id: current.employee_id,
      // });

      // in case of rejected at previous stage
      if (rejected_array.length > 0) {
        const current = list_of_approvers[request.current_level - 1];
        // const updated_level = list_of_approvers[request.current_level - 1];

        // delete array & set to empty
        rejected_array = [];
        request.rejected_array = rejected_array;

        // set completed_or_not to false again
        request.completed_or_not = false;

        // update request data
        const updated_request_data = await request.save();

        // send approve mail to new approver
        const new_encrypt_id = await encrypt(
          `${request._id.toString()}_${updated_request_data.current_level}`,
        );

        await sendMailToUser(
          {
            request_type: request_type_heading_placeholder,
            requested_by: `${employee_data.name} ( ${updated_request_data.requestor_id} )`,
            requested_to: `${current.name} ( ${current.employee_id} )`,
            requested_on: new Date(),
            approver_email_id: current.email_id,
            request_data: request,
            request_link: `${process.env.CLIENT_URL}/${new_encrypt_id}`,
            reciever_email_id: current.email_id,
            logo_url: currentEmployeeCompany.logo_url,
          },
          "request",
        );

        // send notify mail to requestor
        await sendMailToUser(
          {
            request_type: request_type_heading_placeholder,
            requested_by: `${employee_data.name} ( ${request.requestor_id} )`,
            requested_to: `${current.name} ( ${current.employee_id} )`,
            requested_on: request.raised_on,
            action_date: new Date(),
            reciever_email_id: employee_data.email,
            logo_url: currentEmployeeCompany.logo_url,
          },
          "revoke",
        );

        res.status(201).json({
          success: true,
          message: "Request revoked successfully",
          data: updated_request_data,
        });
      }

      // in case approved at previous stage
      else {
        const current = list_of_approvers[request.current_level - 2];

        // delete last entry in accepted array
        await accepted_array.pop();
        request.accepted_array = accepted_array;

        // set current approver id to approver id of last stage
        request.current_approver_id = accepted_array.at(-1).approver_id;

        // decrement current level
        request.current_level -= 1;

        // update request data
        const updated_request_data = await request.save();

        // send notify mail to current approver
        await sendMailToUser(
          {
            request_type: request_type_heading_placeholder,
            requested_by: `${employee_data.name} ( ${updated_request_data.requestor_id} )`,
            requested_to: `${list_of_approvers[current_level - 1].name} ( ${
              list_of_approvers[current_level - 1].employee_id
            } )`,
            requested_on: updated_request_data.raised_on,
            action_date: new Date(),
            reciever_email_id: list_of_approvers[current_level - 1].email_id,
            logo_url: currentEmployeeCompany.logo_url,
          },
          "revoke",
        );

        // send approve mail to new approver
        const new_encrypt_id = await encrypt(
          `${result._id.toString()}_${updated_request_data.current_level}`,
        );

        await sendMailToUser(
          {
            request_type: request_type_heading_placeholder,
            requested_by: `${employee_data.name} ( ${updated_request_data.requestor_id} )`,
            requested_to: `${current.name} ( ${current.employee_id} )`,
            requested_on: new Date(),
            approver_email_id: current.email_id,
            request_data: request,
            request_link: `${process.env.CLIENT_URL}/${new_encrypt_id}`,
            reciever_email_id: current.email_id,
            logo_url: currentEmployeeCompany.logo_url,
          },
          "request",
        );

        // send notify mail to requestor
        await sendMailToUser(
          {
            request_type: request_type_heading_placeholder,
            requested_by: `${employee_data.name} ( ${request.requestor_id} )`,
            requested_to: `${current.name} ( ${current.employee_id} )`,
            requested_on: request.raised_on,
            action_date: new Date(),
            reciever_email_id: employee_data.email,
            logo_url: currentEmployeeCompany.logo_url,
          },
          "revoke",
        );

        res.status(201).json({
          success: true,
          message: "Request revoked successfully",
          data: updated_request_data,
        });
      }
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error while revoking request" });
  }
};
