const router = require("express").Router();
const { addLeave, getLeaves , deleteLeave , editLeave } = require("../controllers/LeavesController");

router.post("/add-leave", addLeave);
router.get("/get-leaves", getLeaves);
router.delete("/delete-leave/:id", deleteLeave)
router.put("/edit-leave/:id" , editLeave)

module.exports = router;
