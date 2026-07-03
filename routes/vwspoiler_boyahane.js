const express = require("express");
const router = express.Router();
const db = require("../models");


router.get("/:barcode", async function (req, res) {
    try {
      let barkod = req.params.barcode;

      if(barkod == "all") {

        let vwSpoiler = await db.localDB
        .query( `SELECT * FROM vwspoiler_boyahane AS vwspoiler_boyahane`, {
          type: db.Sequelize.QueryTypes.SELECT,
        })
        .catch((err) => {
          console.log(err.message);
          throw "İşlem sırasında hata ile karşılaşıldı!";
        });
  
  
      let resp = {
        data: { vwSpoiler: vwSpoiler },
        error: false,
      };
  
      //console.log(resp);
  
      res.json(resp);

        
      } else {

        let vwSpoiler = await db.localDB
        .query( `SELECT * FROM vwspoiler_boyahane AS vwspoiler_boyahane WHERE vwspoiler_boyahane.paintB LIKE :paintB`, {
          type: db.Sequelize.QueryTypes.SELECT,
          replacements: {
            paintB: "%" + barkod + "%" //.split(";").slice(0, 3).join(";") + "%",
          },
        })
        .catch((err) => {
          console.log(err.message);
          throw "İşlem sırasında hata ile karşılaşıldı!";
        });
  
      vwSpoiler = vwSpoiler[0];
  
      if (!vwSpoiler) {
        throw "Barkod bulunamadı!";
      }
  
      let resp = {
        data: { vwSpoiler: vwSpoiler },
        error: false,
      };
  
      //console.log(resp);
  
      res.json(resp);

      }

      
     
    } catch (err) {
      console.error(err);
      res.status(400).json(err);
    }
  });

  router.get("/ALL", async function (req, res) {
    try {
      
      let vwSpoiler = await db.localDB
        .query(`SELECT * FROM vwspoiler_boyahane AS vwspoiler_boyahane`, {
          type: db.Sequelize.QueryTypes.SELECT,
        })
        .catch((err) => {
          console.log(err.message);
          throw "İşlem sırasında hata ile karşılaşıldı!";
        });
  
     
      let resp = {
        data: { vwSpoiler: vwSpoiler },
        error: false,
      };
  
      //console.log(resp);
  
      res.json(resp);
    } catch (err) {
      console.error(err);
      res.status(400).json(err);
    }
  });
  
  module.exports = router;