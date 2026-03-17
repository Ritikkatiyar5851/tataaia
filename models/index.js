const sequelize = require('../config/db');

const Category = require('./category');
const Role = require('./Role');
const User = require('./User');
const Prompt = require('./prompt'); // ⭐ now real model
const PromptCopy = require('./promptCopy');

User.belongsTo(Role, { foreignKey: 'role_id' });
Role.hasMany(User, { foreignKey: 'role_id' });

Category.belongsTo(User, { foreignKey:"created_by", as:"creator" });
User.hasMany(Category, { foreignKey:"created_by" });

Category.belongsTo(User, { foreignKey:"updated_by", as:"updater" });
User.hasMany(Category, { foreignKey:"updated_by" });

Prompt.belongsTo(Category, { foreignKey:"category_id", as:"category" });
Category.hasMany(Prompt, { foreignKey:"category_id" });

Prompt.belongsTo(User, { foreignKey:"created_by", as:"creator" });
User.hasMany(Prompt, { foreignKey:"created_by" });

PromptCopy.belongsTo(User,{ foreignKey:"user_id", as:"copiedBy" });
PromptCopy.belongsTo(User,{ foreignKey:"author_id", as:"author" });
PromptCopy.belongsTo(Prompt,{ foreignKey:"prompt_id" });
PromptCopy.belongsTo(Category,{ foreignKey:"category_id" });

Prompt.belongsTo(User,{ foreignKey:"updated_by", as:"updater" });
User.hasMany(Prompt, { foreignKey:"updated_by" });
Prompt.hasMany(PromptCopy,{
  foreignKey:"prompt_id",
  as:"copies"
});


User.hasMany(Prompt,{ foreignKey:"created_by" });
User.hasMany(Prompt,{
  foreignKey:"created_by",
  as:"userPrompts"
});
User.hasMany(PromptCopy,{ foreignKey:"user_id", as:"copies" });
PromptCopy.belongsTo(User,{ foreignKey:"user_id", as:"user" });

module.exports = {
  sequelize,
  Category,
  Role,
  User,
  Prompt,
  PromptCopy
};
