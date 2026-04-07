const router = require("express").Router();
const {
    addCollectionCategory,
    getCollectionCategories,
    updateOptionInCategory,
    deleteOptionFromCategory,
}= require("../controllers/CollectionCategoryController.js");

router.post("/add-category", addCollectionCategory);
router.get("/get-categories", getCollectionCategories);
router.put("/update-option/:name", updateOptionInCategory);
router.delete("/delete-option/:name", deleteOptionFromCategory);



module.exports = router;