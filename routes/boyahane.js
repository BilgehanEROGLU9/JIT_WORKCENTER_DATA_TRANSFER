const express = require("express");
const router = express.Router();
const db = require("../models");


router.get("/:barcode", async function (req, res) {
    try {
      let barkod = req.params.barcode;

      if(barkod == "all") {

        let tampon = await db.localDB
        .query( `SELECT id, stockName, stockCode, paintB, worksCode, injectionB, colorCode, delmeOK, montajOK, kaynakOK, modelType, status, pTime, cTime, sTime, pPerson, cPerson, sPerson, createdAt, updatedAt FROM boyahane AS boyahane`, {
          type: db.Sequelize.QueryTypes.SELECT,
        })
        .catch((err) => {
          console.log(err.message);
          throw "İşlem sırasında hata ile karşılaşıldı!";
        });
  
  
      let resp = {
        data: { tampon: tampon },
        error: false,
      };
  
      //console.log(resp);
  
      res.json(resp);

        
      } else {

        let tampon = await db.localDB
        .query( `SELECT id, stockName, stockCode, paintB, worksCode, injectionB, colorCode, delmeOK, montajOK, kaynakOK, modelType, status, pTime, cTime, sTime, pPerson, cPerson, sPerson, createdAt, updatedAt FROM boyahane AS boyahane WHERE boyahane.paintB LIKE :paintB`, {
          type: db.Sequelize.QueryTypes.SELECT,
          replacements: {
            paintB: "%" + barkod + "%" //.split(";").slice(0, 3).join(";") + "%",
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
  
      let resp = {
        data: { tampon: tampon },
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
      
      let tampon = await db.localDB
        .query(`SELECT id, stockName, stockCode, paintB, worksCode, injectionB, colorCode, delmeOK, montajOK, kaynakOK, modelType, status, pTime, cTime, sTime, pPerson, cPerson, sPerson, createdAt, updatedAt FROM boyahane AS boyahane`, {
          type: db.Sequelize.QueryTypes.SELECT,
        })
        .catch((err) => {
          console.log(err.message);
          throw "İşlem sırasında hata ile karşılaşıldı!";
        });
  
     
      let resp = {
        data: { tampon: tampon },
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