const async = require("async");
const db = require("../models");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");

const currentFileName = path.basename(__filename, ".js");


const {
 getVwRLineKapamaUretim, setVwRLineKapamaTransfer
} = require("../services/works");


const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

module.exports = () => {
  let isWorking = 0;

  cron.schedule("* * * * *", async () => {
    try {

      if (isWorking) {
      return "işlem devam ettiği için yeni işlem başlatılmadı!";
    } else {
      isWorking = 1;
    }

    log.info("******** START vwRLineKapama ********");


    // console.log(works);


      log.info(`vwSpoilerRLineKapama makinesinden veriler alınıyor...`);
      const products = await getVwRLineKapamaUretim().catch((err) => {
        log.info(
          `getVwRLineKapamaUretim makinesinden veriler alınırken hata ile karşılaşıldı!`
        );
        throw err;
      });

      log.info(`getVwRLineKapamaUretim makinesinden ${products.length} adet kayıt alındı.`);

     

      await async.mapSeries(products, async (item) => {
        log.info(`${item.ID}vwSpoilerRLineKapama üretim verileri kaynak tablosuna yazılıyor...`);

        await db.vwSpoilerRline
          .create({
            DB_ID: item.ID,
            GOVDE_BARKOD:item['GOVDE_BARKOD'].trim(),
            GOVDE_RENK:item['GOVDE_RENK'].trim(),
            GOVDE_TIP:item['GOVDE_TIP'].trim(),
            BIYIK_BARKOD:item['BIYIK_BARKOD'].trim(), 
            BIYIK_RENK:item['BIYIK_RENK'].trim(), 
            BIYIK_TIP:item['BIYIK_TIP'].trim(), 
            FIKSTUR_ADI:item['FIKSTUR_ADI'], 
            BIYIK_PLASMA_DURUM: item['BIYIK_PLASMA_DURUM'],
            GOVDE_PLASMA_DURUM: item['GOVDE_PLASMA_DURUM'],
            GOVDE_DOKUM_DURUM: item['GOVDE_DOKUM_DURUM'],
            GOVDE_BOSTIK_DURUM: item['GOVDE_BOSTIK_DURUM'],
            KAPAMA_DURUM: item['KAPAMA_DURUM'],
            KURLENME_DURUM: item['KURLENME_DURUM'],
            KURLENME_SURESI:item['KURLENME_SURESI'], 
            HATTA_GIRIS_ZAMANI:item['HATTA_GIRIS_ZAMANI'].trim(), 
            HATTAN_CIKIS_ZAMANI:item['HATTAN_CIKIS_ZAMANI'].trim(),
            
          })
          .catch((err) => {
            log.info(
              `vwSpoilerRLineKapama üretim verileri kaynak tablosuna yazılırken hata ile karşılaşıldı!`
            );
            throw err;
          });
        
          log.info(`vwSpoilerRLineKapama üretim  aktarıldı olarak işaretleniyor...`);
          await setVwRLineKapamaTransfer(item.ID,1).catch((err) => {
            log.info(
              `aktarıldı olarak işaretleme sırasında hata ile karşılaşıldı!`
            );
            throw err;
          });
          log.info(`vwSpoilerRLineKapama üretim  aktarıldı olarak işaretlendi.`);
        })

    } catch (err) {
      log.error(err);
      isWorking = 0;

    }

    log.info("******** END ********");
    isWorking = 0;
  });
};
