const express = require("express");
const router = express.Router();
const db = require("../models");

const { getKaynakWorks_canias } = require("../services/works.js");

router.get("/:barcode", async function (req, res) {
  try {
    console.log("kaynakMachineCanias request called");

    let barkod = req.params.barcode.replace('$','');

    console.log(barkod);

    let tampon = await db.localDB
      .query(`SELECT * FROM boyahane WHERE paintB like :paintB`, {
        type: db.Sequelize.QueryTypes.SELECT,
        replacements: {
          paintB: barkod //.split(";").slice(0, 3).join(";") + "%",
        },
      })
      .catch((err) => {
        console.log(err.message);
        throw "İşlem sırasında hata ile karşılaşıldı!";
      });

    tampon = tampon[0];

    if (!tampon) {
      throw "Barkod bulunamadı!";
    }

    if (tampon.status != 1) {
      throw "Tampon Uygun Değil...";
    }

    const worksCode = await getKaynakWorks_canias(
      tampon.modelType.replace("CROS", "CRS "),
      tampon.colorCode
    ).catch((err) => {
      console.log(err.message);
      throw "İşlem sırasında hata ile karşılaşıldı!";
    });

    if (worksCode.length === 0) {
      throw "İş Emri Bulunamadı...";
    }

    let status = tampon.kaynakOK == 0 ? tampon.status : tampon.kaynakOK;

    res.json({
      data: {
        barcode: tampon.paintB,
        color: tampon.colorCode,
        model: tampon.modelType,
        status: status,
        works: worksCode[0],
      },
      error: false,
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({
      data: [],
      error: err,
    });
  }
});

module.exports = router;
