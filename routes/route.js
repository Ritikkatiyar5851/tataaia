

const express = require('express');
const router = express.Router();
const userController = require('../controllers/usercontroller');
const XLSX = require("xlsx");
const { Op } = require("sequelize");
const sequelize = require("../config/db");
const { checkTcken } = require('../auth/auth');
const v = require("../middlewares/allowlist.validators");
const asyncHandler = require("../utils/asyncHandler");
const Category = require("../models/category");
const Prompt = require("../models/prompt");
const upload = require("../middleware/upload");

router.post("/login",userController.loginUser)
router.post("/create_category",userController.createCategory)
router.post("/get_categories",userController.getCategories)
router.post('/create_prompt',userController.createprompt)
router.post('/delete_category',userController.deleteMultipleCategories)
router.post('/get_prompt_withcategory',userController.getAllCategoriesWithPrompts)
router.post('/change_prompt_status',userController.changePromptStatus)
router.post('/update_category',userController.updatecategory)
router.post('/update_prompt',userController.updateprompt)
router.post('/copy_prompt',userController.copyPrompt)
router.post('/get_prompt_copies', userController.getPromptCopies)
router.post('/get_UserPrompt_FullStats',userController.getUserPromptFullStats)
router.get('/get_users_count',userController.getUserscount)
router.get('/getTopContributors',userController.getTopContributors)
router.post('/get_users',userController.getUsers)
router.post('/update_user_role',userController.updateUserRole)
router.post('/learner_login',userController.learnerlogin)
router.post('/get_user_prompt_data',userController.getUserPromptStats)
router.post('/get_user_prompt_details',userController.getUserPromptDetails)
router.get('/get_prompt_status',userController.getpromptstatus)
router.get('/get_category_prompt_count',userController.getCategoryPromptCounts)
router.get('/top_users_by_prompts',userController.getTopUsersByPrompts)
router.get('/get_user_copied_prompts',userController.getTopCopiedPrompts)
router.post('/get_prompt_status_counts',userController.getPromptStatusCounts)
router.post('/get_prompts_updated_by_user',userController.getPromptsUpdatedByUser)
router.post('/get_prompts_list',userController.getPromptsList)



router.post("/upload-prompts", upload.single("file"), async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const { created_by } = req.body;

    if (!req.file) {
      return res.status(400).json({ success: false, message: "Excel file required" });
    }

    if (!created_by) {
      return res.status(400).json({ success: false, message: "created_by is required" });
    }

    const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);

    let inserted = 0;

    for (const row of rows) {

      const categoryName = row.Category?.trim();
      const promptID = row["Prompt ID"]?.toString().trim();
      const promptText = row["Prompt Text"]?.trim();
      const title = row.Title?.trim();
      const primaryChannel = row["Primary Channel"]?.trim();

      if (!categoryName || !promptText) continue;

      let category = await Category.findOne({
        where: sequelize.where(
          sequelize.fn("LOWER", sequelize.col("name")),
          categoryName.toLowerCase()
        ),
        transaction: t,
      }); 

      if (!category) {
        category = await Category.create(
          {
            name: categoryName,
            created_by,
            status: "active",
          },
          { transaction: t }
        );
      }

      await Prompt.create(
        {
          category_id: category.id,
          title: title || null,
          content: promptText,
          prompt_ID: promptID || null,
          primary_channel: primaryChannel || null,
          created_by,
          status: 1,
        },
        { transaction: t }
      );

      inserted++;
    }

    await t.commit();

    return res.json({
      success: true,
      message: "Prompts uploaded successfully",
      inserted,
    });

  } catch (error) {
    await t.rollback();
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
});


module.exports = router;
