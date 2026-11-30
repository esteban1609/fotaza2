
const { DataTypes } = require("sequelize");

const sequelize = require("../config/sequelize");

const Post = require("./Post");

const PostImage = sequelize.define("PostImage", {

    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },

    image: {
        type: DataTypes.TEXT,
        allowNull: false
    }

}, {
    tableName: "post_images",
    timestamps: true
});

Post.hasMany(PostImage, {
    foreignKey: "PostId",
    onDelete: "CASCADE"
});

PostImage.belongsTo(Post, {
    foreignKey: "PostId"
});

module.exports = PostImage;
