const async = require("async");
const db = require("../models");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const { delmeUPDATE, getDelmeUretim } = require("../services/works");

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
      log.info(`delme makinesinde üretimi tamamlanmış kayıtlar bulunuyor...`);
      const products = await getDelmeUretim().catch((err) => {
        log.info(
          `delme makinesinde üretimi tamamlanmış kayıtlar bulunurken hata ile karşılaşıldı!`
        );
        throw err;
      });

      log.info(
        `delme makinesinde üretimi tamamlanmış ${products.length} adet kayıt bulundu.`
      );

      await async
        .mapSeries(products, async (item) => {
          log.info(`kayıt aktarım tablosuna yazılıyor...`);

          await db.delme
            .create({
              stockName: item.TANIM,
              stockCode: item.URUN_KODU,
              paintB: item.TAMPON_BARKOD.replace('$',''),
              worksCode: item.ISEMRI,
              colorCode: item.TAMPON_RENK,
              modelType: "0", //TIP KARSI DB DE BULUNAMADI
              status: item.BDM_ST,
              pTime: item.IS_BITME,
              pPerson: item.SICIL,
            })
            .catch((err) => {
              log.info(`kayıt aktarımı sırasında hata ile karşılaşıldı!`);
              throw err;
            });

          log.info(`kayıt aktarımı başarıyla tamamlandı.`);

          log.info(
            `delme makinesinde üretim kaydı aktarıldı olarak işaretleniyor...`
          );

          await delmeUPDATE(item.TAMPON_BARKOD).catch((err) => {
            log.info(`işaretleme sırasında hata ile karşılaşıldı!`);
            throw err;
          });

          log.info(`işaretleme işlemi başarıyla tamamlandı.`);

          log.info(`boyahane tablosunda delme durumu güncelleniyor...`);

          const boyahane_barkod = item.TAMPON_BARKOD.replace('$','');

          await db.localDB
            .query(
              `UPDATE boyahane SET delmeOK = 1 WHERE paintB like :paintB`,
              {
                type: db.Sequelize.QueryTypes.UPDATE,
                replacements: {
                  paintB:
                    boyahane_barkod //.split(";").slice(0, 3).join(";") + "%",
                },
              }
            )
            .catch((err) => {
              log.info(`güncelleme sırasında hata ile karşılaşıldı!`);
              throw err;
            });
          log.info(`güncelleme işlemi başarıyla tamamlandı.`);
        })
        .catch((err) => {
          throw err;
        });
    } catch (err) {
      log.error(`işlem sırasında hata ile karşılaşıldı!`);
      log.error(err);
    }

    log.info("******** END ********");
    isWorking = 0;
  });
};
