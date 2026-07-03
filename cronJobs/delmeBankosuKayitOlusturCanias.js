const async = require("async");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const {
  getDelme,
  getDelmeWorks_canias, // Bilgehan canias
  saveToDelme,
  setDelmeBankoTransfer,
} = require("../services/works");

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
    log.info(`DELME BANKOSUNA KAYIT OLUŞTURMA İŞLEMİ BAŞLATILIYOR...`);
    try {
      log.info(`yazılacak kayıtlar alınıyor...`);
      let records = await getDelme().catch((err) => {
        log.info(`yazılacak kayıtlar alınırken hata ile karşılaşıldı!`);
        throw err;
      });

      log.info(`yazılacak ${records.length} adet kayıt bulundu.`);

      await async
        .mapSeries(records, async function (n) {
          log.info(`EES'de operasyona uygun işemri aranıyor...`);
          const delmeSTOK = await getDelmeWorks_canias( // Bilgehan canias
            n.TAMPON.replace("CROS", "CRS") + " ",
            n.TAMPON_RENK
          ).catch((err) => {
            log.info(`işemri aranırken hata ile karşılaşıldı!`);
            throw err;
          });

          log.info(
            `${delmeSTOK.length} adet işemri bulundu. Araç Sıra No: '${n.ARAC_SIRA_NO}'`
          );

          if (delmeSTOK.length === 0) {
            log.info(
              `işemri bulunamadığı için devam edilmiyor! Araç Sıra No: '${n.ARAC_SIRA_NO}'`
            );
            return;
          }

          log.info(
            `delme makinesine kayıt yapılıyor... Araç Sıra No: '${n.ARAC_SIRA_NO}'`
          );
          await saveToDelme(
            n.ARAC_SIRA_NO.toString(),
            delmeSTOK[0].ISEMRI_NO,
            n.DIFIZYON,
            n.URUN_KODU,
            n.TANIM,
            n.TARIH,
            n.TAMPON.replace("CRS", "CROS"),
            n.TAMPON_RENK,
            n.HAT_ST == 98 || n.HAT_ST == 99 ? 99 : 0
          ).catch((err) => {
            log.info(`delme makinesine kayıt edilirken hata ile karşılaşıldı!`);
            throw err;
          });
          log.info(`delme makinesine kayıt işlemi başarıyla tamamlandı.`);

          log.info(`"transferOK" olarak işaretleniyor...`);
          await setDelmeBankoTransfer(n.ID).catch((er) => {
            log.info(`"transferOK" işaretlenirken hata ile karşılaşıldı!`);
            throw err;
          });
          log.info(`"transferOK" olarak işaretlendi.`);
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
