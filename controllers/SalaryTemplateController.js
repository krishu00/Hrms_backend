const SalaryTemplate = require("../models/SalaryTemplateModel");
const SalaryComponent = require("../models/SalaryComponentModel");

module.exports.addSalaryTemplate = async (req, res) => {
  try {
    const { name, description, components, effective_date } = req.body;

    if (!name || !components || components.length === 0) {
      return res.status(400).json({
        message: "Template name and components are required.",
        success: false,
      });
    }

    // ⭐ FIX: Map the incoming component array to ensure 'component_id' exists.
    // This handles cases where the client sends the old field name ('component')
    // or sometimes sends an incomplete object.
    // const mappedComponents = components.map((comp) => {
    //   // 1. Check for the old field name ('component') and map it to the new one ('component_id')
    //   if (comp.component && !comp.component_id) {
    //     comp.component_id = comp.component;
    //     delete comp.component;
    //   }

    //   // 2. Ensure 'calculation_type' defaults to 'Inherit' if missing (as per new schema design)
    //   if (!comp.calculation_type) {
    //     comp.calculation_type = "Inherit";
    //   }

    //   // If, after mapping, component_id is still undefined, Mongoose will throw a validation error.
    //   // This mapping ensures that if the ID exists under the old name, it's correctly used.
    //   return comp;
    // });


    const mappedComponents = components.map((comp) => {
      return {
        component_id: comp.component_id || comp.component, 
        
        calculation_type: comp.calculation_type || "Inherit", 
        
        formula_value: comp.formula_value, 
        
        order: comp.order
      };
    });

    const newTemplate = new SalaryTemplate({
      name,
      description,
      components: mappedComponents, 
      effective_date,
    });

    await newTemplate.save();

    res.status(201).json({
      message: "Salary template created successfully.",
      success: true,
      data: newTemplate,
    });
  } catch (error) {
    console.error("Error creating salary template:", error);
    res.status(500).json({
      message: "Server error while creating template.",
      success: false,
      error: error.message,
    });
  }
};

module.exports.getAllSalaryTemplates = async (req, res) => {
  try {
    // ⭐ CORE CHANGE: Use populate to fetch the latest component details
    const salaryTemplates = await SalaryTemplate.find({})
      .populate({
        path: "components.component_id", // Path to the reference field
        model: "SalaryComponent", // Model to populate from
        select:
          "name abbreviation formula_description calculation_type paid_component fixed_component", // Fields to fetch
      })
      .lean(); // Use .lean() for faster read performance

    if (!salaryTemplates || salaryTemplates.length === 0) {
      return res.status(404).json({
        message: "No Salary Templates found.",
        success: false,
        data: [],
      });
    }

    // Optional: Re-structure data to flatten component details for easier frontend consumption
    const formattedTemplates = salaryTemplates.map((template) => {
      // ⭐ FIX: Add filter to ensure component_id is not null (handling dangling references)
      const components = template.components
        .filter((comp) => comp.component_id)
        .map((comp) => ({
          // Template-specific fields
          calculation_type: comp.calculation_type,
          override_value: comp.override_value,
          formula_value:comp.formula_value,
          formula_description:comp.component_id.formula_description,
          order: comp.order,

          // ⭐ Dynamically fetched fields from the latest SalaryComponent
          componentId: comp.component_id._id,
          name: comp.component_id.name,
          abbreviation: comp.component_id.abbreviation,
          default_formula: comp.component_id.formula_description,
          paid_component: comp.component_id.paid_component,
          // ... include other necessary fields from component_id
        }));

      return {
        ...template,
        components, // Overwrite the original components array with the flattened data
      };
    });

    res.status(200).json({
      message: "Salary Templates found.",
      success: true,
      data: formattedTemplates,
    });
  } catch (error) {
    console.error("Error Fetching Salary Templates:", error);
    res.status(500).json({
      message: "Error Fetching Salary Templates.",
      success: false,
      error: error.message,
    });
  }
};

module.exports.deleteSalaryTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    console.log("delete salary template id called ");

    const deleteSalaryTemplate = await SalaryTemplate.findByIdAndDelete(id);
    if (!deleteSalaryTemplate) {
      return res.status(404).json({
        message: "Salary Template component not found.",
        success: false,
      });
    }
    res.status(200).json({
      message: "Salary Template component Deleted .",
      success: true,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to delete Salary Template",
      success: false,
    });
  }
};

module.exports.updateSalaryTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    // clone body so we can safely mutate
    let updateData = { ...req.body };

    // fetch template existence
    const existingTemplate = await SalaryTemplate.findById(id);
    if (!existingTemplate) {
      return res.status(404).json({
        success: false,
        message: "Salary Template not found",
      });
    }

    // Ensure components array is normalized if present
    if (Array.isArray(updateData.components)) {
      const normalized = [];

      // loop and normalize each component entry
      for (let i = 0; i < updateData.components.length; i++) {
        const comp = { ...updateData.components[i] }; // shallow copy
        const errors = [];

        // Priority mapping:
        // 1) comp.component_id (already correct)
        // 2) comp.component (id string from client) -> map to component_id
        // 3) comp._id (maybe frontend passed DB doc) -> map to component_id
        // 4) try lookup by name or abbreviation
        if (!comp.component_id) {
          if (comp.component) {
            comp.component_id = comp.component;
            delete comp.component;
          } else if (comp._id) {
            comp.component_id = comp._id;
            // optional: delete comp._id if you don't want it inside subdoc
            // delete comp._id;
          } else if (comp.name || comp.abbreviation) {
            // try to resolve an existing SalaryComponent by name or abbreviation
            let found = null;
            if (comp._id) {
              // already checked above
            }
            if (!found && comp.abbreviation) {
              found = await SalaryComponent.findOne({
                abbreviation: comp.abbreviation.trim(),
              }).select("_id");
            }
            if (!found && comp.name) {
              found = await SalaryComponent.findOne({
                name: comp.name.trim(),
              }).select("_id");
            }
            if (found) {
              comp.component_id = found._id;
            }
          }
        }

        // If still no component_id -> this is invalid for your schema
        if (!comp.component_id) {
          // collect helpful error for client
          errors.push(
            `Component at index ${i} is missing component_id and could not be resolved. Provide component_id or component (id) or valid name/abbreviation.`
          );
        }

        // Set defaults if needed (example: calculation_type)
        if (!comp.calculation_type) {
          comp.calculation_type = comp.calculation_type || "Inherit"; // adjust default as per your schema
        }

        // ensure order exists if required
        if (typeof comp.order === "undefined" || comp.order === null) {
          comp.order = i + 1;
        }

        if (errors.length) {
          // Return early with helpful 400
          return res.status(400).json({
            success: false,
            message: "Invalid components data",
            details: errors,
          });
        }

        // push normalized comp (optionally delete any temporary keys)
        normalized.push(comp);
      } // end for

      updateData.components = normalized;
    } // end if components

    // Now perform the update (runValidators to enforce schema)
    const updated = await SalaryTemplate.findByIdAndUpdate(id, updateData, {
      new: true,
      runValidators: true,
    });

    return res.status(200).json({
      success: true,
      message: "Salary Template updated successfully",
      data: updated,
    });
  } catch (err) {
    console.error("Error updating salary template:", err);
    // If err is a Mongoose validation error, return 400 with details
    if (err.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        details: err.errors,
      });
    }
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};
