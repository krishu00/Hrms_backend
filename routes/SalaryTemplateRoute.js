const router = require("express").Router();

const {
  addSalaryTemplate,
  getAllSalaryTemplates,
  deleteSalaryTemplate,
  updateSalaryTemplate,
} = require("../controllers/SalaryTemplateController");

router.post("/add_salary_template", addSalaryTemplate);
router.delete("/delete/:id", deleteSalaryTemplate);
router.get("/get_all_salaryTemplates", getAllSalaryTemplates);
router.put("/updateTemplate/:id", updateSalaryTemplate);
module.exports = router;
