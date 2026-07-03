const db = require("../models");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const { getBoyahaneUretim, updateASIS, insertPolish } = require("../services/works");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

module.exports = () => {
  let isWorking = 0;

  cron.schedule("* * * * *", async () => {
    log.info("******** START ********");

    if (isWorking) {
      log.info("işlem devam ettiği için yeni işlem başlatılmadı!");
      return;
    } else {
      isWorking = 1;
    }

    try {
      log.info(`boyahane üretimleri alınıyor...`);
      const products = await getBoyahaneUretim().catch((err) => {
        log.info(`boyahane üretimleri alınırken hata ile karşılaşıldı!`);
        throw err;
      });

      if (products.length == 0) {
        throw `üretim kaydı olmadığı için işleme devam edimiyor.`;
      }

      log.info(
        `şartları sağlayan ${products.length} adet boyahane üretimi bulundu.`
      );

      let rt = await Promise.all(
        products.map(async (item) => {
          log.info(`üretilen parçaya ait işemirleri filtreleniyor...`);

          item.modelType = item.barcode.substr(0, 4);
          item.colorCode = item.barcode.substr(6, 3);
          item.pTime = item.unloading_time_stamp;
          item.stockCode = item.STOKNO;
          item.worksCode = item.ISEMRI_NO;

          log.info(`üretilen parçaya ait işemirleri filtrelendi.`);
          return item;
        })
      ).catch((err) => {
        throw err;
      });

      rt.map(async (x) => {
        let temp = x;

        for (let i = 1; i <= x.loading_parts_on_skid; i++) {
          temp.paintB = x.barcode.replace("%", i);
          
          await db.boyahane.create(temp).catch((err) => {
            log.info(err);
          });

          await insertPolish(temp).catch((err) => {
            log.info(`Polish tablosuna yazılırken hata ile karşılaşıldı! >>> `+err);
          });
        }

        await updateASIS(temp.asisID).catch((err) => {
          log.info(err);
        });
      });
    } catch (err) {
      log.error(err);
    }

    log.info("******** END ********");
    isWorking = 0;
  });
};
