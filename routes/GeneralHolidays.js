const router = require("express").Router();
const {
  createHolidayGroup, // Controller function to create a holiday group
  getHolidayGroups, // Controller function to get all holiday groups for a company
  addHolidayToGroup, // Controller function to add a holiday to a specific group
  getHolidays, // Controller function to get all holidays across all groups
  removeHoliday,
  getHolidayGroupDetails,
  deleteHolidayGroup,
  updateHolidayGroup,
} = require("../controllers/GeneralHolidays");

// Routes for holiday groups
router.post("/add-holiday-group", createHolidayGroup);
router.get("/get-holiday-groups", getHolidayGroups);
router.delete("/holiday-groups/:groupId", deleteHolidayGroup);
router.put("/edit-holiday-group/:holidayGroupId", updateHolidayGroup);
// NEW: Route to get details of a specific holiday group with its leaves
router.get("/holiday-groups/:groupId", getHolidayGroupDetails);
// Route to add a holiday to a specific group
router.post("/holiday-groups/:groupId/add-holiday", addHolidayToGroup);

// Route to get all holidays across all groups for a company
router.get("/get-holidays", getHolidays);

// Route to remove a holiday from a specific group
router.delete("/holiday-groups/:groupId/holidays/:holidayId", removeHoliday);

module.exports = router;

// const router = require("express").Router();
// const { addHoliday  , getHolidays , removeHoliday} = require("../controllers/GeneralHolidays");

// router.post("/add-holidays", addHoliday);
// router.get("/get-holidays", getHolidays);
// router.delete("/delete-holidays/:id", removeHoliday);

// module.exports = router;
