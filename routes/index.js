const express = require('express');
const router = express.Router();

router.use('/kaynak/kaynakMachine', require('./kaynakMachine.js')); // Bilgehan canias

router.use('/delme/delmeMachine', require('./delmeMachine.js'));  // Bilgehan canias

router.use('/works/createWork', require('./createWork.js'));
router.use('/tampon/tamponST', require('./tamponStatus.js'));
router.use('/print/barkod', require('./print.js'));
router.use('/kasa', require('./kasa.js'));
router.use('/vwSpoilerKapama', require('./vwSpoilerKapama.js'));
router.use('/boyahane', require('./boyahane.js'));
router.use('/vwspoiler_boyahane', require('./vwspoiler_boyahane.js'));



module.exports = router;