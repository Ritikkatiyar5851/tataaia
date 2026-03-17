
const Role = require('../models/Role');
const bcrypt = require('bcrypt');
const User=require('../models/User')
const jwt = require('jsonwebtoken');
const { Op } = require("sequelize");
const fs = require("fs");
const CryptoJS = require("crypto-js")
const path = require("path");
const { encryptData, decryptData } = require("../middleware/middleware");
const asyncHandler = require("../utils/asyncHandler");
//const jwt = require("jsonwebtoken");
const Category = require("../models/category")
const Prompt = require('../models/prompt')
const PromptCopy = require('../models/promptCopy')
const PRIVATE_KEY = fs.readFileSync(path.join(__dirname,"../keys/jwt_private.pem"));
const sequelize = require("../config/db");



exports.createUser = async (req, res) => {
  try {
    const body = req.body;

    // Extract important fields
    const {
      login_id,
      password,
      status,
      role_id
    } = body;

    // Auto set login_id → if not given, use AGENTCODE
    const finalLoginId = login_id || body.AGENTCODE || "";

    // Check duplicate using login_id OR AGENTCODE
    const existing = await User.findOne({
      where: {
        [Op.or]: [
          { login_id: finalLoginId },
          { AGENTCODE: body.AGENTCODE }
        ]
      }
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: "User with this login_id or AGENTCODE already exists"
      });
    }

    // Password → default = AGENTCODE
    const finalPassword = password || body.AGENTCODE || "123456";
    const hashedPassword = await bcrypt.hash(finalPassword, 10);
    console.log(hashedPassword)
    // Create user
    const newUser = await User.create({
      _id: generateHexId(),

      login_id: finalLoginId,
      password: hashedPassword,
      status: status || "active",
      role_id: role_id || null,

      // Name fields
      name: body.name || body.NAME || "",
      NAME: body.NAME || body.name || "",

      // Contact
      email: body.email || body.EMAIL || "",
      EMAIL: body.EMAIL || body.email || "",
      MOBILENO: body.MOBILENO || "",
  AGENTCODE: body.AGENTCODE || "",
      USERINACTIVE: body.USERINACTIVE || "",
      DOB: body.DOB || "",
      GENDER: body.GENDER || "",
      STATE: body.STATE || "",
      CITY: body.CITY || "",
      SUPERVISORID: body.SUPERVISORID || "",
      AGENTBRANCHCODE: body.AGENTBRANCHCODE || "",
      AGENTBRANCHNAME: body.AGENTBRANCHNAME || "",
      DESIGNATION: body.DESIGNATION || "",
      APPLICATION_NO: body.APPLICATION_NO || "",
      PARTNER_BA_CD: body.PARTNER_BA_CD || "",
      LEADER_CODE: body.LEADER_CODE || "",
      DESIGNATION_CODE: body.DESIGNATION_CODE || "",
      SUPERVISOR_EMP_CD: body.SUPERVISOR_EMP_CD || "",
      ZONENAME: body.ZONENAME || "",
      FIRM_CODE: body.FIRM_CODE || "",
      FIRM_NAME: body.FIRM_NAME || "",
      FIRM_DESIGNATION_CODE: body.FIRM_DESIGNATION_CODE || "",
      FIRM_DESIGNATION: body.FIRM_DESIGNATION || "",
      AGENT_NSTATUS: body.AGENT_NSTATUS || "",
      STAFF_CD: body.STAFF_CD || "",
      LOGINID: body.LOGINID || "",
      AGENT_CD: body.AGENT_CD || "",
      ACTIVESTATUS: body.ACTIVESTATUS || "",
      EMPLID: body.EMPLID || "",
      DATEOFJOIN: body.DATEOFJOIN || "",
      DEPARTMENT: body.DEPARTMENT || "",
      BIRTHDATE: body.BIRTHDATE || "",
      SEX: body.SEX || "",
      BRANCH: body.BRANCH || "",
      JOBFUNCTION: body.JOBFUNCTION || "",
      SUPERVISOR_ID: body.SUPERVISOR_ID || "",
      GRADE: body.GRADE || "",
      OFFICIALMAIL: body.OFFICIALMAIL || "",
      QUALIFICATION: body.QUALIFICATION || "",
    });

    return res.status(201).json({
      success: true,
      message: "User created successfully",
      data: newUser
    });
 } catch (error) {
    console.error("❌ Error creating user:", error);
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
exports.loginUser = async (req, res) => {
  try {
    // debugger
     const decryptedBody = decryptData(req.body.payload);
     const { login_id, password } = decryptedBody;

    if (!login_id || !password) {
      return res.status(400).json({ message: "Login ID and password are required" });
    }

   
   const user = await User.findOne({
  where:{
    USERINACTIVE:'A',

    role_id:{
      [Op.in]:[1,2]   
    },

    [Op.or]:[
      { LOGINID: login_id.trim() },
      { AGENTCODE: login_id.trim() },
      { APPLICATION_NO: login_id.trim() }
    ]
  },
  include:[{ model:Role }]
});
  
    if (!user || !user.Role) {
      return res.status(404).json({ message: "Invalid login credentials" });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(404).json({ message: "Invalid login credentials" });
    }
    const token = jwt.sign(
      {
    	sub: user.id
      },
      PRIVATE_KEY,
      {
        algorithm: "RS256",
        expiresIn: "120m",
        issuer: "tataaia-newsletter",
        audience: "newsletter-users"
      }
    );
	const encryptedToken = CryptoJS.AES.encrypt(
  token,
  process.env.SECRET_KEY
).toString();
	await user.update({ token });
     const responsePayload = {
    message: "Login successful",
      token: encryptedToken,
      user: {
        id: user.id,
        login_id: user.login_id,
        name: user.name,
        email: user.email,
        role: user.Role.role_name,
        role_id:user.role_id
      }
    };

    return res.status(200).json(
      encryptData(responsePayload)
    );

  } catch (error) {
    console.error("Login Error:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      error: process.env.NODE_ENV === "development" ? error.message : undefined
    });
  }
};

exports.learnerlogin = async (req, res) => {
  try {
    // debugger
     const decryptedBody = decryptData(req.body.payload);
     const { login_id } = decryptedBody;

    if (!login_id) {
      return res.status(400).json({ message: "Login ID are required" });
    }

const user = await User.findOne({
  where: {
     USERINACTIVE: 'A',
      role_id: 3,
    [Op.or]: [
      { LOGINID: login_id.trim() },
      { AGENTCODE: login_id.trim() },
      { APPLICATION_NO: login_id.trim() }
    ]
   
  },
  include: [{ model: Role }]
});

if (!user || !user.Role) {
  return res.status(404).json({ message: "Unauthorized credentials" });
};
    const token = jwt.sign(
      {
    	sub: user.id
      },
      PRIVATE_KEY,
      {
        algorithm: "RS256",
        expiresIn: "120m",
        issuer: "tataaia-newsletter",
        audience: "newsletter-users"
      }
    );
	const encryptedToken = CryptoJS.AES.encrypt(
  token,
  process.env.SECRET_KEY
).toString();
	await user.update({ token });
     const responsePayload = {
    message: "Login successful",
      token: encryptedToken,
      user: {
        id: user.id,
        login_id: user.login_id,
        name: user.name,
        email: user.email,
        role: user.Role.role_name,
        role_id:user.role_id
      }
    };

    return res.status(200).json(
      encryptData(responsePayload)
    );

  } catch (error) {
    console.error("Login Error:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      error: process.env.NODE_ENV === "development" ? error.message : undefined
    });
  }
};

exports.createCategory = async (req, res, next) => {
  try {
    if (!req.body?.payload) {
      return res.status(400).json({
        success: false,
        message: "Invalid request payload"
      });
    }

    let decryptedBody;

    try {
      decryptedBody = decryptData(req.body.payload);
    } catch (e) {
      return res.status(400).json({
        success: false,
        message: "Invalid encrypted data"
      });
    }

    const { name, created_by } = decryptedBody;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Category name is required"
      });
    }

    /* 🔎 Case-insensitive duplicate check */
    const exists = await Category.findOne({
      where: {
        name: name.toLowerCase()
      }
    });

    if (exists) {
      return res.status(409).json({
        success: false,
        message: "Category already exists"
      });
    }

    /* ✅ Create */
    const category = await Category.create({
      name: name.toLowerCase(),
      created_by
    });

    /* 🔐 Encrypt success response */
    const encryptedResponse = encryptData({
      success: true,
      message: "Category created successfully",
      data: category
    });

    return res.status(201).json(encryptedResponse);

  } catch (error) {
    next(error);
  }
};

// exports.getCategories = async (req, res, next) => {
//   try {
//     if (!req.body?.payload) {
//       return res.status(400).json({
//         success: false,
//         message: "Invalid request payload"
//       });
//     }

//     let body;
//     try {
//       body = decryptData(req.body.payload);
//     } catch {
//       return res.status(400).json({
//         success: false,
//         message: "Invalid encrypted data"
//       });
//     }

//     const { page = 1, limit = 10, search = "" } = body;
//     const offset = (page - 1) * limit;

//     const where = search
//       ? { name: { [Op.iLike]: `%${search}%` } }
//       : {};
//     const { count, rows } = await Category.findAndCountAll({
//       where,
//       order: [["createdAt", "DESC"]],
//       offset: Number(offset),
//       limit: Number(limit)
//     });
//     const encryptedResponse = encryptData({
//       success: true,
//       message: "Categories fetched successfully",
//       total: count,
//       page: Number(page),
//       limit: Number(limit),
//       data: rows
//     });

//     return res.status(200).json(encryptedResponse);

//   } catch (error) {
//     next(error);
//   }
// };


exports.getCategories = async (req, res, next) => {
  try {
    if (!req.body?.payload) {
      return res.status(400).json({
        success:false,
        message:"Invalid request payload"
      });
    }

    let body;
    try {
      body = decryptData(req.body.payload);
    } catch {
      return res.status(400).json({
        success:false,
        message:"Invalid encrypted data"
      });
    }

    const { page = 1, limit = 10, search = "" } = body;
    const offset = (page - 1) * limit;

    const where = search
      ? { name: { [Op.iLike]: `%${search}%` } }
      : {};

    const { count, rows } = await Category.findAndCountAll({
      where,
      include: [
        {
          model: User,
          as: "creator",
          attributes: ["id", "name"] // ⭐ name return
        },
        {
      model: User,
      as:"updater",     // ⭐ new
      attributes:["id","name"]
    }
      ],
      order: [["createdAt", "DESC"]],
      offset: Number(offset),
      limit: Number(limit)
    });

    const encryptedResponse = encryptData({
      success:true,
      message:"Categories fetched successfully",
      total: count,
      page:Number(page),
      limit:Number(limit),
      data: rows
    });

    return res.status(200).json(encryptedResponse);

  } catch (error) {
    next(error);
  }
};

// exports.createprompt = async (req, res, next) => {
//   try {
//     /* 🔐 Check encrypted payload */
//     if (!req.body?.payload) {
//       return res.status(400).json({
//         success:false,
//         message:"Invalid payload"
//       });
//     }

//     /* 🔓 Decrypt */
//     let body;
//     try {
//       body = decryptData(req.body.payload); 
//     } catch {
//       return res.status(400).json({
//         success:false,
//         message:"Invalid encrypted data"
//       });
//     }

//     const { category_id, title, content, created_by } = body;

//     if (!category_id || !title || !content) {
//       return res.status(400).json({
//         success:false,
//         message:"category_id and prompt required"
//       });
//     }

//     /* ✅ Save */
//     const saved = await Prompt.create({
//       category_id,
//       title, 
//       content,
//       created_by
//     });

//     /* 🔐 Encrypt response */
//     const encryptedResponse = encryptData({
//       success:true,
//       message:"Prompt saved successfully",
//       data:saved
//     });

//     return res.status(201).json(encryptedResponse);

//   } catch (error) {
//     next(error);
//   }
// };

// exports.createprompt = async (req, res, next) => {
//   try {
//     if (!req.body?.payload) {
//       return res.status(400).json({ success:false, message:"Invalid payload"});
//     }

//     let body;
//     try {
//       body = decryptData(req.body.payload);
//     } catch {
//       return res.status(400).json({ success:false, message:"Invalid encrypted data"});
//     }

//     const { category_id, title, content, created_by } = body;

//     if (!category_id || !title || !content || !created_by) {
//       return res.status(400).json({
//         success:false,
//         message:"category_id, title, content, created_by required"
//       });
//     }

//     const categoryExists = await Category.findByPk(category_id);
//     if (!categoryExists) {
//       return res.status(404).json({
//         success:false,
//         message:"Category not found"
//       });
//     }

//     const saved = await Prompt.create({
//       category_id,
//       title: title.trim(),
//       content: content.trim(),
//       created_by
//     });

//     const encryptedResponse = encryptData({
//       success:true,
//       message:"Prompt saved successfully",
//       data:saved
//     });

//     return res.status(201).json(encryptedResponse);

//   } catch (error) {
//     next(error);
//   }
// };
exports.createprompt = async (req, res, next) => {
  try {
    if (!req.body?.payload) {
      return res.status(400).json({ success:false, message:"Invalid payload"});
    }

    let body;
    try {
      body = decryptData(req.body.payload);
    } catch {
      return res.status(400).json({ success:false, message:"Invalid encrypted data"});
    }

    const { category_id, title, content, created_by } = body;

    if (!category_id || !title || !content || !created_by) {
      return res.status(400).json({
        success:false,
        message:"category_id, title, content, created_by required"
      });
    }

    // 🔎 check category
    const categoryExists = await Category.findByPk(category_id);
    if (!categoryExists) {
      return res.status(404).json({
        success:false,
        message:"Category not found"
      });
    }

    // ⭐ get user role
    const user = await User.findByPk(created_by);

    if (!user) {
      return res.status(404).json({
        success:false,
        message:"User not found"
      });
    }

    // ⭐ role based status
    // const status = user.role_id === 1 ? 1 : 0;
    const status = (user.role_id === 1 || user.role_id === 2) ? 1 : 0;
    const saved = await Prompt.create({
      category_id,
      title: title.trim(),
      content: content.trim(),
      created_by,
      status
    });

    const encryptedResponse = encryptData({
      success:true,
      message:"Prompt saved successfully",
      data:saved
    });

    return res.status(201).json(encryptedResponse);

  } catch (error) {
    next(error);
  }
};


exports.deleteMultipleCategories = async (req, res, next) => {
  try {
    if (!req.body?.payload) {
      return res.status(400).json({ success:false, message:"Invalid payload" });
    }

    let body;
    try {
      body = decryptData(req.body.payload);
    } catch {
      return res.status(400).json({ success:false, message:"Invalid encrypted data" });
    }

    const { ids } = body; // array of ids

    if (!Array.isArray(ids) || !ids.length) {
      return res.status(400).json({
        success:false,
        message:"ids array required"
      });
    }

    /* 🔎 Get categories */
    const categories = await Category.findAll({
      where:{ id:{ [Op.in]: ids } }
    });

    if (!categories.length) {
      return res.status(404).json({
        success:false,
        message:"No categories found"
      });
    }

    /* ⭐ Check dependency prompts */
    const prompts = await Prompt.findOne({
      where:{ category_id:{ [Op.in]: ids } }
    });

    if (prompts) {
      return res.status(400).json({
        success:false,
        message:"Some categories have prompts. Cannot delete."
      });
    }

    /* Save deleted data */
    const deletedData = categories.map(c=>c.toJSON());

    /* ✅ Delete */
    await Category.destroy({
      where:{ id:{ [Op.in]: ids } }
    });

    const encryptedResponse = encryptData({
      success:true,
      message:"Categories deleted successfully",
      deleted:deletedData
    });

    return res.status(200).json(encryptedResponse);

  } catch (error) {
    next(error);
  }
};



// exports.getAllCategoriesWithPrompts = async (req, res, next) => {
//   try {
//     if (!req.body?.payload) {
//       return res.status(400).json({
//         success:false,
//         message:"Invalid payload"
//       });
//     }

//     let body;
//     try {
//       body = decryptData(req.body.payload);
//     } catch {
//       return res.status(400).json({
//         success:false,
//         message:"Invalid encrypted data"
//       });
//     }

//     const {
//       page = 1,
//       limit = 10,
//       search = "",
//       category_id
//         } = body;

//     const offset = (page - 1) * limit;

//     // const where = search
//     //   ? { name:{ [Op.iLike]:`%${search}%` } }
//     //   : {};

//     const where = {
//   ...(search && {
//     name:{ [Op.iLike]:`%${search}%` }
//   }),
//   ...(category_id && { id:category_id })
// };

//     const { count, rows } = await Category.findAndCountAll({
//       where,
//       offset:Number(offset),
//       limit:Number(limit),
//       order:[["id","DESC"]],

//       attributes:["id","name","created_by"],

//       include:[
//         {
//           model:User,
//           as:"creator",
//           attributes:["id","name"]
//         },
//         {
//           model:Prompt,
//           as:"Prompts",
//           attributes:["id","title","content","status","created_by","created_date","updated_by","reason", "updated_date"],
//            include:[
//     {
//       model: User,
//       as:"creator",
//       attributes:["id","name"]
//     },
//       {
//       model: User,
//       as:"updater",     // ⭐ new
//       attributes:["id","name"]
//     },
//      {
//       model: PromptCopy,           // ⭐ new
//       as:"copies",
//       attributes:["copy_count"]
//      }
//   ]
          
//         }
//       ]
//     });

// // const simpleData = rows.map(cat => ({
// //   id: cat.id,
// //   category_name: cat.name,
// //   created_by: cat.creator?.name || null,
// //   prompts: cat.Prompts?.map(p => ({
    
// //     id: p.id,
// //     title: p.title,
// //     content: p.content,
// //     status: p.status,
// //     created_by: p.creator?.name || null,
// //     created_date:p.created_date,
// //     reason: p.reason,
// //     updated_by: p?.updater?.name || null,
// //     updated_date:p.updated_date,
// //     copy_count: totalCopies
// //   })) || []
// // }));
// const simpleData = rows.map(cat => ({
//   id: cat.id,
//   category_name: cat.name,
//   created_by: cat.creator?.name || null,

//   prompts: cat.Prompts?.map(p => {

//     const totalCopies =
//       p.copies?.reduce((sum, c) => sum + (c.copy_count || 0), 0) || 0;

//     return {
//       id: p.id,
//       title: p.title,
//       content: p.content,
//       status: p.status,
//       created_by: p.creator?.name || null,
//       created_date: p.created_date,
//       reason: p.reason,
//       updated_by: p?.updater?.name || null,
//       updated_date: p.updated_date,
//       copy_count: totalCopies 
//     };

//   }) || []
// }));

// const encryptedResponse = encryptData({
//   success:true,
//   message:"Categories fetched",
//   total:count,
//   page:Number(page),
//   limit:Number(limit),
//   data:simpleData
// });

// return res.status(200).json(encryptedResponse);


//   } catch (error) {
//     next(error);
//   }
// };


exports.getAllCategoriesWithPrompts = async (req, res, next) => {
  try {

    // if (!req.body?.payload) {
    //   return res.status(400).json({
    //     success:false,
    //     message:"Invalid payload"
    //   });
    // }

    // let body;
    // try {
    //   body = decryptData(req.body.payload);
    // } catch {
    //   return res.status(400).json({
    //     success:false,
    //     message:"Invalid encrypted data"
    //   });
    // }

    const {
      page = 1,
      limit = 0,
      search = "",
      category_id
    } = req.body;

    const offset = (page - 1) * limit;
    const searchText = search?.trim();

    const where = {
      ...(category_id && { id:category_id }),

      ...(searchText && {
        [Op.or]: [
          { name:{ [Op.iLike]:`%${searchText}%` } },
          { "$Prompts.title$":{ [Op.iLike]:`%${searchText}%` } },
          { "$Prompts.content$":{ [Op.iLike]:`%${searchText}%` } },
          { "$creator.name$":{ [Op.iLike]:`%${searchText}%` } }
        ]
      })
    };

    const { count, rows } = await Category.findAndCountAll({
      where,
      subQuery:false,
      distinct:true,
      offset:Number(offset),
      limit:Number(limit),
      order:[["id","DESC"]],

      attributes:["id","name","created_by"],

      include:[
        {
          model:User,
          as:"creator",
          attributes:["id","name"],
          required:false
        },
        {
          model:Prompt,
          as:"Prompts",
          attributes:["id","title","content","status","created_by","created_date","updated_by","reason","updated_date"],
          required:false,

          include:[
            {
              model:User,
              as:"creator",
              attributes:["id","name"],
              required:false
            },
            {
              model:User,
              as:"updater",
              attributes:["id","name"],
              required:false
            },
            {
              model:PromptCopy,
              as:"copies",
              attributes:["copy_count"],
              required:false
            }
          ]
        }
      ]
    });

    const simpleData = rows.map(cat => ({
      id: cat.id,
      category_name: cat.name,
      created_by: cat.creator?.name || null,

      prompts: cat.Prompts?.map(p => {

        const totalCopies =
          p.copies?.reduce((sum,c)=>sum+(c.copy_count||0),0) || 0;

        return {
          id:p.id,
          title:p.title,
          content:p.content,
          status:p.status,
          created_by:p.creator?.name || null,
          created_date:p.created_date,
          reason:p.reason,
          updated_by:p?.updater?.name || null,
          updated_date:p.updated_date,
          copy_count: totalCopies
        };

      }) || []
    }));

    // const encryptedResponse = encryptData({
    //   success:true,
    //   message:"Categories fetched",
    //   total:count,
    //   page:Number(page),
    //   limit:Number(limit),
    //   data:simpleData
    // });

    // return res.status(200).json(encryptedResponse);
return res.status(200).json({
  success: true,
  message: "Categories fetched",
  total: count,
  page: Number(page),
  limit: Number(limit),
  data: simpleData
});
  } catch (error) {
    next(error);
  }
};



exports.changePromptStatus = async (req, res, next) => {
  try {
    if (!req.body?.payload) {
      return res.status(400).json({
        success:false,
        message:"Invalid payload"
      });
    }

    let body;
    try {
      body = decryptData(req.body.payload);
    } catch {
      return res.status(400).json({
        success:false,
        message:"Invalid encrypted data"
      });
    }

    const { id, status, updated_by, reason } = body;

    if (id === undefined || status === undefined) {
      return res.status(400).json({
        success:false,
        message:"id and status required"
      });
    }

    const prompt = await Prompt.findByPk(id);

    if (!prompt) {
      return res.status(404).json({
        success:false,
        message:"Prompt not found"
      });
    }

    await prompt.update({ status: status, updated_by: updated_by, reason: reason, updated_date: new Date() },
  { where: { id: req.body } });

    const encryptedResponse = encryptData({
      success:true,
      message:"Prompt status updated",
      data:prompt
    });

    return res.status(200).json(encryptedResponse);

  } catch (error) {
    next(error);
  }
};

exports.updatecategory = async (req, res, next) => {
  try {
    if (!req.body?.payload) {
      return res.status(400).json({
        success:false,
        message:"Invalid payload"
      });
    }

    let body;
    try {
      body = decryptData(req.body.payload);
    } catch {
      return res.status(400).json({
        success:false,
        message:"Invalid encrypted data"
      });
    }

    const { id, name,updated_by } = body;

    if (id === undefined || name === undefined) {
      return res.status(400).json({
        success:false,
        message:"id and status required"
      });
    }

    const category = await Category.findByPk(id);

    if (!category) {
      return res.status(404).json({
        success:false,
        message:"Category not found"
      });
    }

    await Category.update({ name: name,updated_by:updated_by },
  { where: { id: body.id } });

    const encryptedResponse = encryptData({
      success:true,
      message:"category updated",
      data:category
    });

    return res.status(200).json(encryptedResponse);

  } catch (error) {
    next(error);
  }
};


// exports.updateprompt = async (req, res, next) => {
//   try {
//     if (!req.body?.payload) {
//       return res.status(400).json({
//         success:false,
//         message:"Invalid payload"
//       });
//     }

//     let body;
//     try {
//       body = decryptData(req.body.payload);
//     } catch {
//       return res.status(400).json({
//         success:false,
//         message:"Invalid encrypted data"
//       });
//     }

//     const { id, title, content, updated_by,category_id } = body;

//     if (id === undefined || title === undefined || content === undefined) {
//       return res.status(400).json({
//         success:false,
//         message:"id is required"
//       });
//     }

//     const prompt = await Prompt.findByPk(id);

//     if (!prompt) {
//       return res.status(404).json({
//         success:false,
//         message:"prompt not found"
//       });
//     }

//     await Prompt.update({ title: title, content: content, updated_by:updated_by, category_id:category_id,  updated_date: new Date()  },
//   { where: { id: body.id } });

//     const encryptedResponse = encryptData({
//       success:true,
//       message:"prompt updated",
//       data:prompt
//     });

//     return res.status(200).json(encryptedResponse);

//   } catch (error) {
//     next(error);
//   }
// };


exports.updateprompt = async (req, res, next) => {
  try {

    if (!req.body?.payload) {
      return res.status(400).json({
        success:false,
        message:"Invalid payload"
      });
    }

    let body;
    try {
      body = decryptData(req.body.payload);
    } catch {
      return res.status(400).json({
        success:false,
        message:"Invalid encrypted data"
      });
    }

    const { id, title, content, updated_by, category_id } = body;

    if (!id || !title || !content) {
      return res.status(400).json({
        success:false,
        message:"id, title, content required"
      });
    }

    const prompt = await Prompt.findByPk(id);

    if (!prompt) {
      return res.status(404).json({
        success:false,
        message:"prompt not found"
      });
    }

    prompt.title = title.trim();
    prompt.content = content.trim();
    prompt.updated_by = updated_by;
    prompt.category_id = category_id;
    prompt.updated_date = new Date();
    prompt.status= 1;

    await prompt.save();

    const encryptedResponse = encryptData({
      success:true,
      message:"prompt updated",
      data:prompt
    });

    return res.status(200).json(encryptedResponse);

  } catch (error) {
    next(error);
  }
};



exports.copyPrompt = async (req, res) => {
  try {

    if (!req.body?.payload) {
      return res.status(400).json(
        encryptData({
          success: false,
          message: "Invalid payload"
        })
      );
    }

    const body = decryptData(req.body.payload);

    const { user_id, prompt_id, category_id } = body;

    if (!user_id || !prompt_id || !category_id) {
      return res.status(400).json(
        encryptData({
          success: false,
          message: "Required fields missing"
        })
      );
    }

    const prompt = await Prompt.findByPk(prompt_id);

    if (!prompt) {
      return res.status(404).json(
        encryptData({
          success: false,
          message: "Prompt not found"
        })
      );
    }

    const author_id = prompt.created_by;

    let record = await PromptCopy.findOne({
      where: { user_id, prompt_id }
    });

    if (record) {
      await record.increment("copy_count");
    } else {
      await PromptCopy.create({
        user_id,
        prompt_id,
        category_id,
        author_id
      });
    }
 const totalCopies = await PromptCopy.sum("copy_count",{
      where:{ prompt_id }
    });
    return res.status(200).json(
      encryptData({
        success: true,
        message: "Prompt copy tracked successfully",
         prompt_id,
         total_copy_count: totalCopies || 0
      })
    );

  } catch (e) {
    console.error(e);

    return res.status(500).json(
      encryptData({
        success: false,
        message: "Internal server error"
      })
    );
  }
};

exports.getPromptCopies = async (req,res)=>{
  try{

    const data = await PromptCopy.findAll({
      order:[["id","DESC"]],
      include:[
        {
          model:User,
          as:"copiedBy",
          attributes:["id","name","email"]
        },
        {
          model:User,
          as:"author",
          attributes:["id","name"]
        },
        {
          model:Prompt,
          attributes:["id","title","content","status"]
        },
        {
          model:Category,
          attributes:["id","name"]
        }
      ]
    });

    // ⭐ user total copy count map
    const userCounts = {};

    data.forEach(r=>{
      const uid = r.user_id;
      userCounts[uid] = (userCounts[uid] || 0) + r.copy_count;
    });

    const formatted = data.map(r=>({
      id:r.id,
      copy_count:r.copy_count,

      user:{
        id:r.copiedBy?.id,
        name:r.copiedBy?.name,
        email:r.copiedBy?.email,
        total_copy_count:userCounts[r.user_id] || 0
      },

      author:{
        id:r.author?.id,
        name:r.author?.name
      },

      prompt:{
        id:r.Prompt?.id,
        title:r.Prompt?.title,
        content:r.Prompt?.content,
        status:r.Prompt?.status
      },

      category:{
        id:r.Category?.id,
        name:r.Category?.name
      }
    }));

    return res.status(200).json(
      encryptData({
        success:true,
        message:"Copy analytics fetched",
        data:formatted
      })
    );

  }catch(e){
    console.error(e);

    return res.status(500).json(
      encryptData({
        success:false,
        message:"Internal server error"
      })
    );
  }
};

// exports.getUserPromptFullStats = async (req,res)=>{
//   try{

//     const users = await User.findAll({
//       where:{ role_id:3 },

//       attributes:["id","name","email"],

//       include:[
//         {
//           model:Prompt,
//           attributes:[
//             "id",
//             "title",
//             "content",
//             "status",
//             "created_date",
//             "updated_date"
//           ],
//           required:false
//         }
//       ]
//     });

//     // ⭐ format
//     const formatted = users.map(u=>{

//       const allPrompts = u.Prompts || [];

//       const approvedPrompts = allPrompts.filter(p=>p.status===1);

//       return{
//         id:u.id,
//         name:u.name,
//         email:u.email,

//         total_prompt_count: allPrompts.length,
//         approved_prompt_count: approvedPrompts.length,

//         prompts: approvedPrompts   // only approved prompt details
//       };
//     });

//     // return res.status(200).json(
//     //   encryptData({
//     //     success:true,
//     //     message:"User prompt stats",
//     //     data:formatted
//     //   })
//     // );
//     return res.status(200).json({
//   success: true,
//   message: "User prompt stats",
//   data: formatted
// });

//   }catch(e){
//     console.error(e);
//     return res.status(500).json(
//       encryptData({
//         success:false,
//         message:"Internal server error"
//       })
//     );
//   }
// };

exports.getUserPromptFullStats = async (req,res)=>{
  try{

    const prompts = await Prompt.findAll({
      include:[
        {
          model:User,
          as:"creator",
          attributes:["id","name","email","role_id"],

        },
        {
          model:User,
          as:"updater",
          attributes:["id","name"]
        }
      ],
      order:[["created_by","ASC"]]
    });

    const map = {};

    prompts.forEach(p=>{
      const uid = p.created_by;

      if(!map[uid]){
        map[uid] = {
          user_id:uid,
          name:p.creator?.name,
          email:p.creator?.email,
          total_prompt_count:0,
          approved_prompt_count:0,
          prompts:[]
        };
      }

      map[uid].total_prompt_count++;

      if(p.status===1){
        map[uid].approved_prompt_count++;
        map[uid].prompts.push({
          id:p.id,
          title:p.title,
          content:p.content,
          created_date:p.created_date,
          updated_date:p.updated_date,
          updated_by:p?.updater?.name || null
        });
      }
    });

    const formatted = Object.values(map)
      .sort((a,b)=>b.total_prompt_count - a.total_prompt_count);
       return res.status(200).json(
       encryptData({
         success:true,
         message:"User prompt stats",
         data:formatted
       })
     );


  }catch(e){
    console.error(e);
    return res.status(500).json({
      success:false,
      message:"Internal server error"
    });
  }
};

exports.getUserscount = async (req,res)=>{
  try{


    const prompts = await Prompt.findAll({
      include:[
        {
          model:User,
          as:"creator",
          attributes:["id","name","email","role_id"]
        },
        {
          model:User,
          as:"updater",
          attributes:["id","name"]
        }
      ],
      order:[["created_by","ASC"]]
    });


    const map = {};

    prompts.forEach(p=>{
      const uid = p.created_by;

      if(!map[uid]){
        map[uid] = {
          user_id:uid,
          name:p.creator?.name,
          email:p.creator?.email,
          total_prompt_count:0,
          approved_prompt_count:0,
          prompts:[]
        };
      }

      map[uid].total_prompt_count++;

      if(p.status===1){
        map[uid].approved_prompt_count++;
        map[uid].prompts.push({
          id:p.id,
          title:p.title,
          content:p.content,
          created_date:p.created_date,
          updated_date:p.updated_date,
          updated_by:p?.updater?.name || null
        });
      }
    });

    const formatted = Object.values(map)
      .sort((a,b)=>b.total_prompt_count - a.total_prompt_count);


  const totalCategories = await Category.count();

const totalPrompts = await Prompt.count({
  where:{ status:1 }
});

const usersWithPrompts = await Prompt.count({
  where:{ status:1 },
  distinct:true,
  col:"created_by"
});
    return res.status(200).json(
      encryptData({
        success:true,
        message:"User prompt stats",

        summary:{
          total_categories: totalCategories,
          total_users_with_prompts: usersWithPrompts,
          total_prompts: totalPrompts
        },

        // data:formatted
      })
    );
//     return res.status(200).json({
//   success:true,
//   message:"User prompt stats",
//   summary:{
//     total_categories: totalCategories,
//     total_users_with_prompts: usersWithPrompts,
//     total_prompts: totalPrompts
//   },
// //   data:formatted
// });

  }catch(e){
    console.error(e);
    return res.status(500).json({
      success:false,
      message:"Internal server error"
    });
  }
};

// exports.getTopContributors = async (req,res)=>{
//   try{

//     /* ======================
//        USER PROMPT STATS
//     ======================= */

//     const users = await User.findAll({
//       attributes:["id","name","email","role_id"],
//       include:[
//         {
//           model:Prompt,
//           as:"userPrompts",
//           attributes:["id","status"]
//         }
//       ]
//     });

//     const leaderboard = users.map(u=>{

//       const prompts = u.userPrompts || [];

//       const approved = prompts.filter(p=>p.status===1).length;
//       const rejected = prompts.filter(p=>p.status===2).length;
//       const pending  = prompts.filter(p=>p.status===0).length;

//       return{
//         user_id:u.id,
//         name:u.name,
//         email:u.email,
//         role_id:u.role_id,
//         total_prompts:prompts.length,
//         approved_prompts:approved,
//         rejected_prompts:rejected,
//         pending_prompts:pending
//       };
//     })
//     .filter(u=>u.total_prompts>0)
//     .sort((a,b)=> b.approved_prompts - a.approved_prompts || b.total_prompts - a.total_prompts);

//     /* ======================
//        GLOBAL PROMPT COUNTS
//     ======================= */

//     const totalApproved = await Prompt.count({ where:{ status:1 }});
//     const totalPending  = await Prompt.count({ where:{ status:0 }});
//     const totalRejected = await Prompt.count({ where:{ status:2 }});
//     const totalAll      = await Prompt.count();

//     /* ======================
//        COPY COUNT PER USER
//     ======================= */

//     const copies = await PromptCopy.findAll({
//       attributes:[
//         "user_id",
//         [Sequelize.fn("COUNT", Sequelize.col("id")), "copy_count"]
//       ],
//       include:[
//         {
//           model:User,
//           as:"user",
//           attributes:["id","name","email","role_id"]
//         }
//       ],
//       group:["user_id","user.id"],
//       raw:false
//     });

//     const copyStats = copies.map(c=>({
//       user_id:c.user_id,
//       name:c.user?.name,
//       email:c.user?.email,
//       role_id:c.user?.role_id,
//       copy_count:Number(c.get("copy_count"))
//     }));

//     /* ======================
//        RESPONSE
//     ======================= */

//     return res.status(200).json({
//       success:true,
//       message:"Top contributors",

//       summary:{
//         total_prompts:totalAll,
//         approved:totalApproved,
//         pending:totalPending,
//         rejected:totalRejected
//       },

//       leaderboard,
//       copy_stats:copyStats
//     });

//   }catch(e){
//     console.error(e);
//     return res.status(500).json({
//       success:false,
//       message:"Internal server error"
//     });
//   }
// };

const { Sequelize, fn, col, literal } = require("sequelize");

exports.getTopContributors = async (req,res)=>{
  try{


    const leaderboard = await User.findAll({
      attributes:[
        "id",
        "name",
        "email",
        "role_id",

        [fn("COUNT", col("userPrompts.id")), "total_prompts"],

        [
          fn("SUM",
            literal(`CASE WHEN "userPrompts"."status" = 1 THEN 1 ELSE 0 END`)
          ),
          "approved_prompts"
        ],
        [
          fn("SUM",
            literal(`CASE WHEN "userPrompts"."status" = 0 THEN 1 ELSE 0 END`)
          ),
          "pending_prompts"
        ],
        [
          fn("SUM",
            literal(`CASE WHEN "userPrompts"."status" = 2 THEN 1 ELSE 0 END`)
          ),
          "rejected_prompts"
        ]
      ],
      include:[
        {
          model:Prompt,
          as:"userPrompts",
          attributes:[],
          required:false
        }
      ],
      group:["User.id"],
      order:[
        [literal(`approved_prompts`),"DESC"],
        [literal(`total_prompts`),"DESC"]
      ],
      raw:true
    });

    const [totalAll,totalApproved,totalPending,totalRejected] = await Promise.all([
      Prompt.count(),
      Prompt.count({ where:{ status:1 }}),
      Prompt.count({ where:{ status:0 }}),
      Prompt.count({ where:{ status:2 }})
    ]);

    const copyStats = await PromptCopy.findAll({
      attributes:[
        "user_id",
        [fn("COUNT", col("PromptCopy.id")), "copy_count"]
      ],
      include:[
        {
          model:User,
          as:"user",
          attributes:["id","name","email","role_id"]
        }
      ],
      group:[
        "user_id",
        "user.id",
        "user.name",
        "user.email",
        "user.role_id"
      ],
      raw:true
    });

    /* ======================
       RESPONSE
    ======================= */

    return res.status(200).json({
      success:true,
      message:"Top contributors",

    //   summary:{
    //     total_prompts:totalAll,
    //     approved:totalApproved,
    //     pending:totalPending,
    //     rejected:totalRejected
    //   },

      leaderboard,
    //   copy_stats:copyStats
    });

  }catch(e){
    console.error(e);
    return res.status(500).json({
      success:false,
      message:"Internal server error"
    });
  }
};

exports.getUsers = async (req,res)=>{
  try{

    if(!req.body?.payload){
      return res.status(400).json({
        success:false,
        message:"Invalid payload"
      });
    }

    let body;

    try{
      body = decryptData(req.body.payload);
    }catch{
      return res.status(400).json({
        success:false,
        message:"Invalid encrypted data"
      });
    }

    const {
      page = 1,
      limit = 10,
      search = ""
    } = body;

    const offset = (Number(page)-1) * Number(limit);

    const where = search
      ? {
          [Op.or]:[
            { name:{ [Op.iLike]:`%${search}%` } },
            { EMAIL:{ [Op.iLike]:`%${search}%` } },
            { LOGINID:{ [Op.iLike]:`%${search}%` } },
            { APPLICATION_NO:{ [Op.iLike]:`%${search}%` } },
            { AGENTCODE:{ [Op.iLike]:`%${search}%` } }
          ]
        }
      : {};

    const { count, rows } = await User.findAndCountAll({
      where,
      offset:Number(offset),
      limit:Number(limit),
      order:[["id","DESC"]],
      attributes:{ exclude:["password"] }
    });

    const encryptedResponse = encryptData({
      success:true,
      message:"Users list",
      total:count,
      page:Number(page),
      limit:Number(limit),
      data:rows
    });

    return res.status(200).json(encryptedResponse);

  }catch(e){
    console.error(e);
    return res.status(500).json({
      success:false,
      message:"Internal server error"
    });
  }
};

exports.updateUserRole = async (req,res)=>{
  try{


    if(!req.body?.payload){
      return res.status(400).json({
        success:false,
        message:"Invalid payload"
      });
    }

    let body;

    try{
      body = decryptData(req.body.payload);
    }catch{
      return res.status(400).json({
        success:false,
        message:"Invalid encrypted data"
      });
    }

    const { id, role_id } = body;

    if(!id || role_id===undefined){
      return res.status(400).json({
        success:false,
        message:"id and role_id required"
      });
    }

    const user = await User.findByPk(id);

    if(!user){
      return res.status(404).json({
        success:false,
        message:"User not found"
      });
    }

    await user.update({ role_id });

    const encryptedResponse = encryptData({
      success:true,
      message:"Role updated successfully",
      data:{
        id:user.id,
        role_id:user.role_id
      }
    });

    return res.status(200).json(encryptedResponse);

  }catch(e){
    console.error(e);
    return res.status(500).json({
      success:false,
      message:"Internal server error"
    });
  }
};



exports.getUserPromptStats = async (req, res) => {
  try {

 if(!req.body?.payload){
      return res.status(400).json({
        success:false,
        message:"Invalid payload"
      });
    }

    let body;

    try{
      body = decryptData(req.body.payload);
    }catch{
      return res.status(400).json({
        success:false,
        message:"Invalid encrypted data"
      });
    }

    const {
     user_id
    } = body;
    if (!user_id) {
      return res.status(400).json({
        success: false,
        message: "user_id is required"
      });
    }

    const [
      totalPrompts,
      approvedPrompts,
      pendingPrompts,
      rejectedPrompts
    ] = await Promise.all([

      Prompt.count({
        where: { created_by: user_id }
      }),

      Prompt.count({
        where: { created_by: user_id, status: 1 }
      }),

      Prompt.count({
        where: { created_by: user_id, status: 0 }
      }),

      Prompt.count({
        where: { created_by: user_id, status: 2 }
      })

    ]);

    const copySum = await PromptCopy.sum("copy_count", {
      where: { user_id }
    });

     const encryptedResponse = encryptData({
     success: true,
      message: "User prompt stats",
      data: {
        user_id: Number(user_id),
        total_prompts: totalPrompts,
        approved_prompts: approvedPrompts,
        pending_prompts: pendingPrompts,
        rejected_prompts: rejectedPrompts,
        total_copy_prompt_count: copySum || 0
      }
    });

    return res.status(200).json(encryptedResponse);
  } catch (e) {
    console.error(e);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

// exports.getUserPromptDetails = async (req, res) => {
//   try {

//  if(!req.body?.payload){
//       return res.status(400).json({
//         success:false,
//         message:"Invalid payload"
//       });
//     }

//     let body;

//     try{
//       body = decryptData(req.body.payload);
//     }catch{
//       return res.status(400).json({
//         success:false,
//         message:"Invalid encrypted data"
//       });
//     }

//     const {
//      user_id, from, to
//     } = body;
//     if (!user_id) {
//       return res.status(400).json({
//         success: false,
//         message: "user_id is required"
//       });
//     }

//     let dateFilter = {};

//     if (from && to) {
//       dateFilter = {
//         created_date: {
//           [Op.between]: [new Date(from), new Date(to)]
//         }
//       };
//     }

//     const prompts = await Prompt.findAll({

//       attributes:[
//         "id",
//         "title",
//         "content",
//         "status",
//         "created_date",

//         [
//           sequelize.fn(
//             "COALESCE",
//             sequelize.fn("SUM", sequelize.col("copies.copy_count")),
//             0
//           ),
//           "total_copies"
//         ]
//       ],

//       where:{
//         created_by:user_id,
//         ...dateFilter
//       },

//       include:[
//         {
//           model:Category,
//           as:"category",   
//           attributes:["name"]
//         },
//         {
//           model:PromptCopy,
//           as:"copies",
//           attributes:[],
//           required:false
//         }
//       ],

//       group:[
//         "Prompt.id",
//         "category.id"
//       ],

//       order:[
//         ["created_date","DESC"]
//       ]

//     });

//      const encryptedResponse = encryptData({
//       success:true,
//       message:"User prompt details",
//       data:prompts
//     });

//     return res.status(200).json(encryptedResponse);

//   } catch (e) {

//     console.error(e);

//     return res.status(500).json({
//       success:false,
//       message:"Internal server error"
//     });

//   }
// };

exports.getUserPromptDetails = async (req, res) => {
  try {

    const { user_id, from, to } = req.body;

    if (!user_id) {
      return res.status(400).json({
        success: false,
        message: "user_id is required"
      });
    }

    let dateFilter = {};

    if (from && to) {
      dateFilter = {
        created_date: {
          [Op.between]: [new Date(from), new Date(to)]
        }
      };
    }

    const prompts = await Prompt.findAll({

      attributes:[
        "id",
        "title",
        "content",
        "status",
        "created_date",

        [
          sequelize.fn(
            "COALESCE",
            sequelize.fn("SUM", sequelize.col("copies.copy_count")),
            0
          ),
          "total_copies"
        ]
      ],

      where:{
        created_by:user_id,
        ...dateFilter
      },

      include:[
        {
          model: Category,
          as:"category",
          attributes:["name"]
        },
        {
          model: PromptCopy,
          as:"copies",
          attributes:[],
          required:false
        }
      ],

      group:[
        "Prompt.id",
        "category.id"
      ],

      order:[
        ["created_date","DESC"]
      ]

    });

    return res.status(200).json({
      success:true,
      message:"User prompt details fetched",
      data:prompts
    });

  } catch (e) {

    console.error(e);

    return res.status(500).json({
      success:false,
      message:"Internal server error"
    });

  }
};

exports.getpromptstatus = async (req,res)=>{
  try{


    const leaderboard = await User.findAll({
      attributes:[
        "id",
        "name",
        "email",
        "role_id",

        [fn("COUNT", col("userPrompts.id")), "total_prompts"],

        [
          fn("SUM",
            literal(`CASE WHEN "userPrompts"."status" = 1 THEN 1 ELSE 0 END`)
          ),
          "approved_prompts"
        ],
        [
          fn("SUM",
            literal(`CASE WHEN "userPrompts"."status" = 0 THEN 1 ELSE 0 END`)
          ),
          "pending_prompts"
        ],
        [
          fn("SUM",
            literal(`CASE WHEN "userPrompts"."status" = 2 THEN 1 ELSE 0 END`)
          ),
          "rejected_prompts"
        ]
      ],
      include:[
        {
          model:Prompt,
          as:"userPrompts",
          attributes:[],
          required:false
        }
      ],
      group:["User.id"],
      order:[
        [literal(`approved_prompts`),"DESC"],
        [literal(`total_prompts`),"DESC"]
      ],
      raw:true
    });

    const [totalAll,totalApproved,totalPending,totalRejected] = await Promise.all([
      Prompt.count(),
      Prompt.count({ where:{ status:1 }}),
      Prompt.count({ where:{ status:0 }}),
      Prompt.count({ where:{ status:2 }})
    ]);


    const encryptedResponse = encryptData({
     success:true,
      message:"prompt status counts",

      summary:{
        total_prompts:totalAll,
        approved:totalApproved,
        pending:totalPending,
        rejected:totalRejected
      },
    });

    return res.status(200).json(encryptedResponse);

  }catch(e){
    console.error(e);
    return res.status(500).json({
      success:false,
      message:"Internal server error"
    });
  }
};

exports.getCategoryPromptCounts = async (req, res) => {
  try {

    const categories = await Category.findAll({

      attributes: [
        "id",
        "name",
        [
          sequelize.fn("COUNT", sequelize.col("Prompts.id")),
          "prompt_count"
        ]
      ],

      include: [
        {
          model: Prompt,
          attributes: [],
          where: {
            status: 1
          },
          required: false
        }
      ],

      group: ["Category.id"],

      order: [
        [sequelize.literal("prompt_count"), "DESC"]
      ]

    });

   
 
     const encryptedResponse = encryptData({
     success:true,
      message:"prompt status counts",
      data: categories
      
    });

    return res.status(200).json(encryptedResponse);

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};

exports.getTopUsersByPrompts = async (req, res) => {
  try {

    const users = await User.findAll({

      attributes: [
        "id",
        "name",
        "email",
        [
          sequelize.fn("COUNT", sequelize.col("userPrompts.id")),
          "total_prompts"
        ]
      ],

      include: [
        {
          model: Prompt,
          as: "userPrompts",
          attributes: [],
           attributes: [],
          where: {
            status: 1   
          },
          required: false
        }
      ],

      group: ["User.id"],

      order: [
        [sequelize.literal("total_prompts"), "DESC"]
      ],

      limit: 5,

      subQuery: false,  

      raw: true

    });

    return res.status(200).json({
      success: true,
      message: "Top 5 users by prompt count",
      data: users
    });

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};



// exports.getTopUsersByPromptCopies = async (req, res) => {
//   try {

//     const users = await PromptCopy.findAll({

//       attributes: [
//         "user_id",
//         [
//           sequelize.fn("SUM", sequelize.col("PromptCopy.copy_count")),
//           "total_copies"
//         ]
//       ],

//       include: [
//         {
//           model: User,
//           as: "user",
//           attributes: [
//             "id",
//             "name",
//             "email",
//             "login_id",
//             "AGENTCODE",
//             "APPLICATION_NO",
//             "EMAIL",
//             "LOGINID"
//           ]
//         }
//       ],

//       group: [
//         "user_id",
//         "user.id",
//         "user.name",
//         "user.email",
//         "user.login_id",
//         "user.AGENTCODE",
//         "user.APPLICATION_NO",
//         "user.EMAIL",
//         "user.LOGINID"
//       ],

//       order: [
//         [sequelize.literal("total_copies"), "DESC"]
//       ],

//       limit: 5,

//       subQuery: false

//     });

  
//      const encryptedResponse = encryptData({
//      success:true,
//        message: "Top 5 users by prompt copies",
//       data: users
//     });

//     return res.status(200).json(encryptedResponse);

//   } catch (error) {

//     console.error(error);

//     return res.status(500).json({
//       success: false,
//       message: "Internal server error"
//     });

//   }
// };
exports.getTopCopiedPrompts = async (req, res) => {
  try {

    const prompts = await PromptCopy.findAll({

      attributes: [
        "prompt_id",
        [
          sequelize.fn("SUM", sequelize.col("PromptCopy.copy_count")),
          "total_copies"
        ],
        [
          sequelize.col("Prompt.title"),
          "Prompt_title"
        ]
      ],

      include: [
        {
          model: Prompt,
          attributes: []
        }
      ],

      group: [
        "prompt_id",
        "Prompt.id"
      ],

      order: [
        [sequelize.literal("total_copies"), "DESC"]
      ],

      limit: 5,

      raw: true   

    });   
    const encryptedResponse = encryptData({
     success:true,
       message: "Top copied prompts",
      data: prompts

    });

    return res.status(200).json(encryptedResponse);

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};


exports.getPromptStatusCounts = async (req, res) => {
  try {

     if (!req.body?.payload) {
      return res.status(400).json({ success:false, message:"Invalid payload"});
    }

    let body;
    try {
      body = decryptData(req.body.payload);
    } catch {
      return res.status(400).json({ success:false, message:"Invalid encrypted data"});
    }

    const { user_id} = body;

    if (!user_id) {
      return res.status(400).json({
        success:false,
        message:"user_id is required"
      });
    }


    const [approvedCount, rejectedCount, pendingCount] = await Promise.all([

      Prompt.count({
        where: {
          updated_by: user_id,
          status: 1
        }
      }),

      Prompt.count({
        where: {
          updated_by: user_id,
          status: 2
        }
      }),

      Prompt.count({
        where: {
          status: 0
        }
      })

    ]);

     const encryptedResponse = encryptData({
     success:true,
       message: "Top copied prompts",
       data: {
        approved_prompts: approvedCount,
        rejected_prompts: rejectedCount,
        pending_prompts: pendingCount
      }

    });

    return res.status(200).json(encryptedResponse);


  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};

exports.getPromptsUpdatedByUser = async (req, res) => {
    try {
if (!req.body?.payload) {
      return res.status(400).json({ success:false, message:"Invalid payload"});
    }

    let body;
    try {
      body = decryptData(req.body.payload);
    } catch {
      return res.status(400).json({ success:false, message:"Invalid encrypted data"});
    }

    const { user_id, from, to } = body;

    if (!user_id) {
      return res.status(400).json({
        success: false,
        message: "user_id is required"
      });
    }

    let dateFilter = {};
    if (from && to) {
      dateFilter = {
        updated_date: {
          [Op.between]: [
            new Date(from),
            new Date(to)
          ]
        }
      };
    }

    const prompts = await Prompt.findAll({

      attributes: [
        "id",
        "title",
        "content",
        "status",
        "created_date",
        "updated_date"
      ],

      where: {
        updated_by: user_id,
        status: { [Op.in]: [1, 2] },
        ...dateFilter
      },

      include: [
        {
          model: Category,
          as: "category",
          attributes: ["id", "name"]
        },
        {
          model: User,
          as: "creator",
          attributes: [
            "id",
            "name",
            "email",
            "login_id",
            "AGENTCODE",
            "APPLICATION_NO",
            "LOGINID",
            "EMAIL"
          ]
        }
      ],

      order: [
        ["updated_date", "DESC"]
      ]

    });

  
 const encryptedResponse = encryptData({
     success:true,
       message: "Prompts updated by user",
      data: prompts

    });

    return res.status(200).json(encryptedResponse);
  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};


exports.getPromptsList = async (req, res, next) => {
  try {

    const {
      page = 1,
      limit = 10,
      search = "",
      category_id,
      status
    } = req.body;

    const offset = (page - 1) * limit;
    const searchText = search?.trim();

 const where = {
  ...(category_id && { category_id }),
  ...(status !== undefined && status !== "" && { status })
};

const searchCondition = searchText
  ? {
      [Op.or]: [
        { title: { [Op.iLike]: `%${searchText}%` } },
        { content: { [Op.iLike]: `%${searchText}%` } },
        { "$category.name$": { [Op.iLike]: `%${searchText}%` } },
        { "$creator.name$": { [Op.iLike]: `%${searchText}%` } }
      ]
    }
  : {};

const prompts = await Prompt.findAll({
  where: {
    ...where,
    ...searchCondition
  },

  subQuery: false,
  distinct: true,

  offset: Number(offset),
  limit: Number(limit),

  order: [["id", "DESC"]],

  attributes: [
    "id",
    "title",
    "content",
    "status",
    "created_by",
    "created_date",
    "updated_by",
    "updated_date",
    "reason"
  ],

  include: [
    {
      model: Category,
      as: "category",
      attributes: ["id", "name"]
    },
    {
      model: User,
      as: "creator",
      attributes: ["id", "name"]
    },
    {
      model: User,
      as: "updater",
      attributes: ["id", "name"]
    },
    {
      model: PromptCopy,
      as: "copies",
      attributes: ["copy_count"],
      required: false
    }
  ]
});

    const simpleData = prompts.map(p => {

      const totalCopies =
        p.copies?.reduce((sum, c) => sum + (c.copy_count || 0), 0) || 0;

      return {
        id: p.id,
        title: p.title,
        content: p.content,
        category_id: p.category?.id || null,
        category_name: p.category?.name || null,
        status: p.status,
        created_by: p.creator?.name || null,
        created_date: p.created_date,
        updated_by: p.updater?.name || null,
        updated_date: p.updated_date,
        reason: p.reason,
        copy_count: totalCopies
      };

    });

    return res.status(200).json({
      success: true,
      message: "Prompts fetched",
      total: simpleData.length,
      page: Number(page),
      limit: Number(limit),
      data: simpleData
    });

  } catch (error) {
    next(error);
  }
};
