const async = require("async");
const db = require("../models");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const { getKaynak, kaynakUPDATE } = require("../services/works");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

module.exports = () => {
  let isWorking = 0;

  cron.schedule("* * * * *", async () => {
    if (isWorking) {
      return "işlem devam ettiği için yeni işlem başlatılmadı!";
    } else {
      isWorking = 1;
    }

    log.info("******** START ********");
    try {
      log.info(`kaynak makinesinden veriler alınıyor...`);
      const products = await getKaynak().catch((err) => {
        log.info(
          `kaynak makinesinden veriler alınırken hata ile karşılaşıldı!`
        );
        throw err;
      });

      //console.log(products);

      log.info(`kaynak makinesinden ${products.length} adet kayıt alındı.`);

      await async.mapSeries(products, async (item) => {
        log.info(`kaynak üretim verileri kaynak tablosuna yazılıyor...`);
        await db.kaynak
          .create({
            stockName: item.TANIM,
            stockCode: item.URUN_KODU,
            paintB: item.TAMPON_BARKOD.replace('$',''),
            workCode: item.ISEMRI,
            colorCode: item.TAMPON_RENK,
            modelType: "0", //TIP KARSI DB DE BULUNAMADI
            status: item.QP_ST,
            pTime: item.IS_BITME,
            pPerson: item.SICIL,
          })
          .catch((err) => {
            log.info(
              `kaynak üretim verileri kaynak tablosuna yazılırken hata ile karşılaşıldı!`
            );
            throw err;
          });
        log.info(`kaynak üretim verileri kaynak tablosuna yazıldı.`);

        log.info(`kaynak üretim  aktarıldı olarak işaretleniyor...`);
        await kaynakUPDATE(item.TAMPON_BARKOD).catch((err) => {
          log.info(
            `aktarıldı olarak işaretleme sırasında hata ile karşılaşıldı!`
          );
          throw err;
        });
        log.info(`kaynak üretim  aktarıldı olarak işaretlendi.`);

        log.info(`boyahane tablosunda kaynak durumu güncelleniyor...`);
        const boyahane_barkod = item.TAMPON_BARKOD.replace('$','');

        await db.localDB
          .query(`UPDATE boyahane SET kaynakOK = :QP_ST WHERE paintB like :paintB`, {
            type: db.Sequelize.QueryTypes.UPDATE,
            replacements: {
              paintB: boyahane_barkod, //.split(";").slice(0, 3).join(";") + "%",
              QP_ST:item.QP_ST
            },
          })
          .catch((err) => {
            log.info(
              `boyahane tablosunda kaynak durumu güncellenirken hata ile karşılaşıldı!`
            );
            throw err;
          });

        log.info(`boyahane tablosunda kaynak durumu güncellendi.`);
      });
    } catch (err) {
      log.error(err);
    }

    log.info("******** END ********");
    isWorking = 0;
  });
};
