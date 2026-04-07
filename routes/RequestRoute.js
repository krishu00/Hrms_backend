const router = require("express").Router();
const {
  employeeLeave,
  WorkFromHome,
  newAsset,
  getAllLeaveRequests,
  regulariseAttendance,
  repairAsset,
  applyCompOff,
  requestToHR,
  getAllRequestedToMe,
  getRequestDetails,
  getAllRequestedByMe,
  getDirectReporteesRequest,
  getAppliedCompOff,
  downloadCompOffRequestsExcel,
  getAllRegularizationRequests,
  downloadRegularizationExcel,
  getAllrequestInDateRange
  // getRequestDetailsByToken
} = require("../controllers/RequestHandleController");
// const {approveOrRejectByToken} = require("../controllers/ApproveController")

router.post("/leave", employeeLeave);
router.post("/work_from_home", WorkFromHome);
router.post("/new_asset", newAsset);
router.post("/repair_asset", repairAsset);
router.post("/request_to_hr", requestToHR);
router.post("/regularise_attendance", regulariseAttendance);
router.get("/get_All_regularization_request" ,getAllRegularizationRequests )
router.get("/download_All_regularization_request" ,downloadRegularizationExcel)
router.get("/all_leave-requests", getAllLeaveRequests);
router.get("/get_requests_in_dateRange" , getAllrequestInDateRange)

router.post("/apply-compOff", applyCompOff);

router.get('/get_applied_compoff', getAppliedCompOff);
router.get("/download_compoff_requests_excel", downloadCompOffRequestsExcel);
router.get("/get_requested_to_me", getAllRequestedToMe);
router.get("/get_all_requested_by_me", getAllRequestedByMe);
router.get("/get_direct_reportees_request", getDirectReporteesRequest);
// router.get("/get_request_details/:id", getRequestDetails);
// router.get("/public/request/:token", getRequestDetailsByToken);
// router.post("/public/request/:token/action", approveOrRejectByToken);


// define dynamic routes in end

module.exports = router;
