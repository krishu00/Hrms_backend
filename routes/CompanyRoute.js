const router = require("express").Router();
const {
  getAllEmployees,
  addNewEmployee,
  editEmployeeData,
  fetchEmployeesNames,
  getParticularEmployee,
  getCompanyPrefix,
  generateEmployeeID,
  addNewCompany,
  getParticularEmployeePersonalDetails,
  checkEmployeIdExist,
  getReportingManagers,
  getReporteesAttendance,
  getCompanyName
} = require("../controllers/CompanyController");

router.get("/get_company_prefixes", getCompanyPrefix);
router.get("/getCompanyName/:companyCode" , getCompanyName)
router.get("/:companyCode/employees", getAllEmployees);
router.get("/:companyCode/employees-names", fetchEmployeesNames);
router.get("/:companyCode/employee/:employeeId", getParticularEmployee);
router.get("/employee-details", getParticularEmployeePersonalDetails);
router.get("/:companyCode/check-employee-id/:employeeId" , checkEmployeIdExist)
router.post("/new", addNewCompany);
router.post("/:companyCode/generate-employee-id", generateEmployeeID);
router.post("/:companyCode/create-employee", addNewEmployee);
router.put("/:companyCode/edit-employee/:employeeId", editEmployeeData);
// NEW ROUTE → Reporting Manager Hierarchy
router.get("/reporting-team", getReportingManagers);
router.get("/reportees_attendance", getReporteesAttendance);


module.exports = router;
