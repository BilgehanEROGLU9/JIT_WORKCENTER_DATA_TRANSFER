const express = require("express");
const router = express.Router();
const db = require("../models");


router.get("/:barcode", async function (req, res) {
  try {
    console.log("kaynakMachine request called");

    let barkod = req.params.barcode;

    console.log(barkod);

    let tampon = await db.localDB
      .query(`SELECT * FROM vwspoiler WHERE BARKOD like :barcode ORDER BY ID DESC LIMIT 1`, {
        type: db.Sequelize.QueryTypes.SELECT,
        replacements: {
            barcode: "%"+barkod+"%" //.split(";").slice(0, 3).join(";") + "%",
        },
      })
      .catch((err) => {
        console.log(err.message);
        throw "İşlem sırasında hata ile karşılaşıldı!";
      });

    tampon = tampon[0];

    if (!tampon) {
      
    let rline = await db.localDB
    .query(`SELECT *,CONCAT(GOVDE_BARKOD,';',BIYIK_BARKOD) as BARKOD FROM vwspoilerrline where CONCAT(GOVDE_BARKOD,';',BIYIK_BARKOD) like :barcode ORDER BY ID DESC LIMIT 1`, {
      type: db.Sequelize.QueryTypes.SELECT,
      replacements: {
          barcode: "%"+barkod+"%" //.split(";").slice(0, 3).join(";") + "%",
      },
    })
    .catch((err) => {
      console.log(err.message);
      throw "İşlem sırasında hata ile karşılaşıldı!";
    });
    rline = rline[0];

    if(!rline)
      throw "Barkod bulunamadı!";
      else {

        res.json({
          data: {
            PARCA_TIP: 'RSIK',
            PARCA_RENK: rline.BIYIK_RENK,
            BARKOD: rline.BARKOD,
            status: rline.status
          },
          error: false,
        });
      }
    }else {

      res.json({
        data: {
          PARCA_TIP: tampon.PARCA_TIP,
          PARCA_RENK: tampon.PARCA_RENK,
          BARKOD: tampon.BARKOD,
          status: tampon.status
        },
        error: false,
      });

    }

    //if (tampon.status != 1) {
    //  throw "Barkod Uygun Değil...";
    //}


   
  } catch (err) {
    console.error(err);
    res.status(400).json({
      data: [],
      error: err,
    });
  }
});

module.exports = router;
