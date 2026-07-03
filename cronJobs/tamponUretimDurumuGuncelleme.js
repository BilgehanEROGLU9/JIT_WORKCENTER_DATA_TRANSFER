const async = require("async");
const logger = require("simple-node-logger");
const path = require("path");

const {
  getTamponST,
  setBankoTransfer,
  setTamponST,
} = require("../services/works");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

module.exports = async (message) => {
  log.info("******** START ********");
  try {
    if (message) {
      log.info(message);
    }

    log.info(
      `üretimi tamamlanmış tampon bilgileri montaj bankosundan alınıyor...`
    );
    const items = await getTamponST().catch((err) => {
      log.info(
        `üretimi tamamlanmış tampon bilgileri montaj bankosundan alınırken hata ile karşılaşıldı!`
      );
      throw err;
    });

    log.info(`aktarım yapılacak ${items.length} adet kayıt bulundu.`);

    await async
      .mapSeries(items, async function (n) {
        log.info(`ID=${n.ID} için üretim durumu güncelleniyor...`);
        await setTamponST(
          n.ISEMRI,
          n.DIFIZYON,
          n.ARAC_SIRA_NO,
          n.URUN_KODU,
          n.HAT_ST
        ).catch((err) => {
          log.error(`üretim durumu güncelleme sırasında hata ile karşılaşıldı!`);
          throw err;
        });
        log.info(`ID=${n.ID} için üretim durumu güncellendi.`);

        log.info(`ID=${n.ID} aktarıldı olarak işaretleniyor...`);
        await setBankoTransfer(n.ID).catch((err) => {
          log.error(
            `ID=${n.ID} aktarıldı olarak işaretlenirken hata ile karşılaşıldı!`
          );
          throw err;
        });
        log.info(`ID=${n.ID} aktarıldı olarak işaretlendi.`);
      })
      .catch((err) => {
        log.error("işlem sırasında hata ile karşılaşıldı!");
        throw err;
      });

    log.info("işlem Tamamlandı.");
  } catch (err) {
    log.error(err);
  }

  log.info("******** END ********");
};
