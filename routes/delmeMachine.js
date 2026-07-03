const express = require("express");
const router = express.Router();
const db = require("../models");

const { getDelmeWorks_canias } = require("../services/works.js");

router.get("/:barcode", async function (req, res) {
  try {
    let barkod = req.params.barcode.replace('$','');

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
      throw "Barkod Bulunamadı...";
    }

    if (tampon.kaynakOK != 2 && tampon.status != 1) {
      throw "Tampon QP Kaynak Yapılmamış...";
    }

    const worksCode = await getDelmeWorks_canias(
      tampon.modelType.replace("CROS", "CRS "),
      tampon.colorCode
    ).catch((err) => {
      throw err;
    });

    if (worksCode.length === 0) {
      throw "İş Emri Bulunamadı...";
    }

    let status = tampon.delmeOK == 0 ? tampon.status : tampon.delmeOK;

    res.json({
      data: {
        barcode: tampon.paintB,
        color: tampon.colorCode,
        model: tampon.modelType.replace("CROS", "CRS "),
        status: status,
        works: worksCode[0],
      },
      error: false,
    });
  } catch (err) {
    res.status(400).json({
      data: [],
      error: err,
    });
  }
});

module.exports = router;
