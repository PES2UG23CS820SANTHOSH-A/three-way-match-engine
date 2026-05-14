const express = require("express");
const { getMatchResult, rerunMatch } = require("../controllers/matchController");

const router = express.Router();

router.get("/:poNumber", getMatchResult);
router.post("/:poNumber/rerun", rerunMatch);

module.exports = router;
