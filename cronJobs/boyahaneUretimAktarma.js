const db = require("../models");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const { getBoyahaneUVTUretim, boyahaneUretimKaydet,updateBoyahaneUretim } = require("../services/works");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

module.exports = () => {
  let isWorking = 0;

  cron.schedule("* * * * *", async () => {
    log.info("******** Boayahen Uretim AKTARMA START ********");

    if (isWorking) {
      log.info("işlem devam ettiği için yeni işlem başlatılmadı!");
      return;
    } else {
      isWorking = 1;
    }

    try {
      log.info(`boyahane üretimleri alınıyor...`);
      const products = await getBoyahaneUVTUretim().catch((err) => {
        log.info(`boyahane üretimleri alınırken hata ile karşılaşıldı!`);
        throw err;
      });

      if (products.length == 0) {
        throw `üretim kaydı olmadığı için işleme devam edimiyor.`;
      }

      log.info(
        `şartları sağlayan ${products.length} adet boyahane üretimi bulundu.`
      );

      

      products.map(async (x) => {
        
        try{

            await boyahaneUretimKaydet(x);
            await updateBoyahaneUretim(x.id);

        }
        catch(ex){
            console.log(ex)
        }
        

        console.log(x)

      });
    } catch (err) {
      log.error(err);
    }

    log.info("******** END ********");
    isWorking = 0;
  });
};
