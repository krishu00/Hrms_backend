const router = require("express").Router();
const { getAllApproveRequest  , downloadApprovedRequestsExcel} = require("../controllers/AcceptedRequestController");

router.get("/get_all_approve", getAllApproveRequest);
router.get("/download_approved_requests_excel", downloadApprovedRequestsExcel);
module.exports= router;