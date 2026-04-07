const CollectionCategory = require("../models/CollectionCategoryModel.js");

addCollectionCategory = async (req, res) => {
  try {
    const { name, options } = req.body;

    console.log("Incoming Data:", req.body);

    // Validate inputs
    if (!name || typeof name !== "string") {
      return res.status(400).json({
        success: false,
        message: "Category name is required and must be a string",
      });
    }

    if (
      !Array.isArray(options) ||
      !options.every((opt) => typeof opt === "string")
    ) {
      return res.status(400).json({
        success: false,
        message: "Options must be an array of strings",
      });
    }

    const normalizedName = name.toLowerCase().trim();

    // Check if name already exists
    const existing = await CollectionCategory.findOne({ name: normalizedName });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: "Category name already exists",
      });
    }

    const newCategory = new CollectionCategory({
      name: normalizedName,
      options,
    });
    console.log("New Category:", newCategory);

    await newCategory.save();

    return res.status(201).json({
      success: true,
      message: "Collection category created successfully",
      newCategory,
    });
  } catch (error) {
    // Handle MongoDB duplicate key error
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "Duplicate key error: Category name already exists",
        error: error.message,
      });
    }

    // Handle any other internal error
    return res.status(500).json({
      success: false,
      message: "Internal server error while creating category",
      error: error.message,
    });
  }
};


getCollectionCategories = async (req, res) => {
  try {
    const data = await CollectionCategory.find({});
    data ? res.status(200).json(data) : res.status(400).json({ message : "No data found" })
  }catch(err) {
    console.log(err)
    res.status(500).json({ message: "Internal Server Error" })
  }
}



deleteOptionFromCategory = async (req, res) => {
  try {
    const { name } = req.params;
    const { optionToDelete } = req.body;

    // Validate inputs
    if (!name || typeof name !== "string" || !optionToDelete || typeof optionToDelete !== "string") {
      return res.status(400).json({
        success: false,
        message: "Both 'name' (as param) and 'optionToDelete' (in body) must be non-empty strings",
      });
    }

    const normalizedName = name.toLowerCase().trim();

    const updatedCategory = await CollectionCategory.findOneAndUpdate(
      { name: normalizedName },
      { $pull: { options: optionToDelete } },
      { new: true }
    );

    if (!updatedCategory) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Option '${optionToDelete}' removed successfully from category '${normalizedName}'`,
      updatedCategory,
    });
  } catch (error) {
    console.error("Error deleting option:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while deleting option",
      error: error.message,
    });
  }
};

updateOptionInCategory = async (req, res) => {
  try {
    const { name } = req.params;
    const { newOption } = req.body;

    if (!name || typeof name !== "string" || !newOption || typeof newOption !== "string") {
      return res.status(400).json({
        success: false,
        message: "'name' (as param) and 'newOption' (in body) are required and must be strings",
      });
    }

    const normalizedName = name.toLowerCase().trim();

    const updatedCategory = await CollectionCategory.findOneAndUpdate(
      { name: normalizedName },
      { $addToSet: { options: newOption } }, // Will only add if not present
      { new: true }
    );

    if (!updatedCategory) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Option '${newOption}' ensured in '${normalizedName}'`,
      updatedCategory,
    });
  } catch (error) {
    console.error("Error updating option:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while updating option",
      error: error.message,
    });
  }
};


module.exports = { addCollectionCategory, getCollectionCategories, deleteOptionFromCategory, updateOptionInCategory }
