const router = require("express").Router();
const {
  getAllSalaryComponents,
  addNewSalaryComponent,
  deleteSalaryComponent,
  updateSalaryComponent,
  downloadSalaryAdjustmentExcel
} = require("../controllers/SalaryComponentController");

router.get("/get_all", getAllSalaryComponents);
router.post("/add_salary_component", addNewSalaryComponent);
router.delete("/delete/:id", deleteSalaryComponent)
router.put("/update/:id", updateSalaryComponent);

// router.get("/download_salaryAdjustment" ,downloadSalaryAdjustmentExcel )

module.exports = router;
