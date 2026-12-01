const express = require("express");

const router = express.Router();

const {
    showProfile,
    showEditProfile,
    updateProfile
} = require("../controllers/user.controller");

router.get("/users/:id", showProfile);

router.get(
    "/profile/edit",
    showEditProfile
);

router.get(
    "/profile",
    (req, res) => {
        return res.redirect(`/users/${req.session.user.id}`);
    }
);

router.post(
    "/profile/edit",
    updateProfile
);

module.exports = router;