const Post = require("../models/Post");
const PostImage = require("../models/PostImage");
const Report = require("../models/Report");
const User = require("../models/User");
const sequelize = require("../config/sequelize");


const MAX_IMAGE_SIZE = 6 * 1024 * 1024;
const MAX_TOTAL_IMAGES_SIZE = 30 * 1024 * 1024;

const validateImages = (images) => {

    let totalSize = 0;

    for (const image of images) {

        if (typeof image !== "string") {
            throw new Error("Imagen inválida");
        }

        const match = image.match(
            /^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/]+=*)$/
        );

        if (!match) {
            throw new Error("Formato de imagen inválido");
        }

        const base64 = match[1];

        const padding = base64.endsWith("==") ? 2 :
            base64.endsWith("=") ? 1 : 0;

        const imageSize = Math.floor(
            (base64.length * 3) / 4
        ) - padding;

        if (imageSize > MAX_IMAGE_SIZE) {
            throw new Error("Cada imagen puede pesar como máximo 6 MB");
        }

        totalSize += imageSize;
    }

    if (totalSize > MAX_TOTAL_IMAGES_SIZE) {
        throw new Error("El tamaño total de las imágenes supera los 30 MB");
    }
};


const showCreatePost = (req, res) => {

    res.render("create-post");
};


const createPost = async (req, res) => {

    try {

        const {
            title,
            description,
            images,
            tags,
            copyright,
            watermarkText
        } = req.body;

        // Convertir el JSON recibido en un arreglo de imágenes
        let imagesArray;

        try {
            imagesArray = JSON.parse(images);
        } catch {
            throw new Error("Formato de imágenes inválido");
        }

        // Validar cantidad de imágenes
        if (
            !Array.isArray(imagesArray) ||
            imagesArray.length < 1 ||
            imagesArray.length > 5
        ) {
            throw new Error("La publicación debe tener entre 1 y 5 imágenes");
        }

        if (copyright === "on" && !watermarkText?.trim()) {
            throw new Error("Debés ingresar el texto de la marca de agua");
        }

        // Validar que todas sean imágenes Base64
        validateImages(imagesArray);

        // Guardar publicación e imágenes en una transacción
        await sequelize.transaction(async (transaction) => {

            const post = await Post.create({

                title,

                description,

                // Mantener la primera imagen para compatibilidad
                image: imagesArray[0],

                tags,

                copyright: copyright === "on",

                UserId: req.session.user.id

            }, { transaction });

            // Guardar todas las imágenes relacionadas
            await PostImage.bulkCreate(

                imagesArray.map(image => ({
                    image,
                    PostId: post.id
                })),

                { transaction }
            );

        });

        req.session.message = {
            type: "success",
            text: "Publicación creada correctamente"
        };

        return res.redirect("/");

    } catch (error) {

        console.error(error);

        req.session.message = {
            type: "danger",
            text: "Error creando publicación"
        };

        return res.redirect("/");
    }
};



const showEditPost = async (req, res) => {

    try {

        const { id } = req.params;

        const post = await Post.findByPk(id, {
            include: [
                {
                    model: PostImage
                }
            ]
        });

        if (!post || post.deleted) {

            req.session.message = {
                type: "warning",
                text: "Post no encontrado"
            };

            return res.redirect("/");
        }

        if (post.UserId !== req.session.user.id) {

            req.session.message = {
                type: "danger",
                text: "No autorizado"
            };

            return res.redirect("/");
        }

        const report = await Report.findOne({
            where: {
                PostId: id
            }
        });

        if (report) {

            req.session.message = {
                type: "warning",
                text: "No podés modificar una publicación que tiene denuncias"
            };

            return res.redirect("/");
        }

        res.render("edit-post", {
            post
        });

    } catch (error) {

        console.error(error);

        req.session.message = {
            type: "danger",
            text: "Error cargando edición"
        };

        return res.redirect("/");
    }
};



const updatePost = async (req, res) => {

    try {

        const { id } = req.params;

        const { title, description } = req.body;

        const post = await Post.findByPk(id, {
            include: [
                {
                    model: PostImage
                }
            ]
        });

        if (!post || post.deleted) {

            req.session.message = {
                type: "warning",
                text: "Post no encontrado"
            };

            return res.redirect("/");
        }

        if (post.UserId !== req.session.user.id) {

            req.session.message = {
                type: "danger",
                text: "No autorizado"
            };

            return res.redirect("/");
        }

        const report = await Report.findOne({
            where: {
                PostId: id
            }
        });

        if (report) {

            req.session.message = {
                type: "warning",
                text: "No podés modificar una publicación que tiene denuncias"
            };

            return res.redirect("/");
        }

        // Obtener imágenes actuales
        let currentImages = post.PostImages.map(item => ({
            id: item.id,
            image: item.image
        }));

        // Compatibilidad con publicaciones antiguas
        if (currentImages.length === 0 && post.image) {
            currentImages.push({
                id: null,
                image: post.image
            });
        }

        // Procesar imágenes que se quieren eliminar
        let removeImages = req.body.removeImages || [];

        if (!Array.isArray(removeImages)) {
            removeImages = [removeImages];
        }

        const removedIds = removeImages.map(Number);

        currentImages = currentImages.filter(image =>
            !removedIds.includes(image.id)
        );

        // Procesar imágenes nuevas
        let newImages = [];

        if (req.body.newImages) {

            newImages = JSON.parse(req.body.newImages);

            if (!Array.isArray(newImages)) {
                throw new Error("Formato de imágenes inválido");
            }
        }

        if (newImages.length > 0) {
            validateImages(newImages);
        }
        
        const finalImages = [
            ...currentImages,
            ...newImages.map(image => ({
                id: null,
                image
            }))
        ];

        if (finalImages.length < 1 || finalImages.length > 5) {
            throw new Error("La publicación debe tener entre 1 y 5 imágenes");
        }

        await sequelize.transaction(async (transaction) => {

            // Actualizar título, descripción e imagen principal
            await post.update({
                title,
                description,
                image: finalImages[0].image
            }, { transaction });

            // Eliminar imágenes seleccionadas
            if (removedIds.length > 0) {

                await PostImage.destroy({
                    where: {
                        id: removedIds,
                        PostId: post.id
                    },
                    transaction
                });
            }

            // Agregar imágenes nuevas
            const imagesToCreate = newImages.map(image => ({
                image,
                PostId: post.id
            }));

            if (imagesToCreate.length > 0) {

                await PostImage.bulkCreate(
                    imagesToCreate,
                    { transaction }
                );
            }

            // Si era una publicación antigua, crear el registro de su primera imagen
            if (post.PostImages.length === 0 && currentImages.length > 0) {

                await PostImage.create({
                    image: currentImages[0].image,
                    PostId: post.id
                }, { transaction });
            }

        });

        req.session.message = {
            type: "success",
            text: "Publicación actualizada correctamente"
        };

        return res.redirect("/dashboard");

    } catch (error) {

        console.error(error);

        req.session.message = {
            type: "danger",
            text: "Error actualizando publicación"
        };

        return res.redirect("/");
    }
};




const deletePost = async (req, res) => {

    try {

        const { id } = req.params;

        const post = await Post.findByPk(id);

        if (!post || post.deleted) {

            req.session.message = {
                type: "warning",
                text: "Publicación no encontrada"
            };

            return res.redirect("/");
        }

        const isOwner = post.UserId === req.session.user.id;
        const isAdmin = req.session.user.role === "admin";

        if (!isOwner && !isAdmin) {

            req.session.message = {
                type: "danger",
                text: "No autorizado"
            };

            return res.redirect("/");
        }

        await post.update({
            deleted: true
        });

        // Contabilizar únicamente las bajas realizadas por el validador
        if (isAdmin && !isOwner) {

            const owner = await User.findByPk(post.UserId);

            if (owner) {

                const newCount = owner.removedPostsCount + 1;

                await owner.update({
                    removedPostsCount: newCount,
                    active: newCount >= 3 ? false : owner.active
                });

                if (newCount >= 3) {
                    req.session.message = {
                        type: "warning",
                        text: "Publicación eliminada. El autor alcanzó 3 bajas y su cuenta fue desactivada."
                    };
                }
            }
        }

        if (!req.session.message) {
            req.session.message = {
                type: "success",
                text: "Publicación dada de baja correctamente"
            };
        }

        return res.redirect(isAdmin ? "/reports" : "/dashboard");

    } catch (error) {

        console.error(error);

        req.session.message = {
            type: "danger",
            text: "Error dando de baja la publicación"
        };

        return res.redirect("/");
    }
};


const toggleComments = async (req, res) => {

    try {

        const post = await Post.findByPk(
            req.params.id
        );

        if (
            post.UserId !== req.session.user.id
        ) {

            return res.redirect("/");
        }

        await post.update({

            commentsEnabled: !post.commentsEnabled
        });

        res.redirect("/");

    } catch (error) {

        console.error(error);

        res.redirect("/");
    }
};

module.exports = {
    showCreatePost,
    createPost,
    showEditPost,
    updatePost,
    deletePost,
    toggleComments
};

