const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

const { setMontajIskartaST } = require("../services/works");

//Jit Üretim Oluşturma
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
      log.info(`işlem başlatıldı.`);
      await setMontajIskartaST().catch((err) => {
        log.info(`işlem sırasında hata ile karşılaşıldı!`);
        throw err;
      });
      log.info(`işlem tamamlandı.`);
    } catch (err) {
      log.error(err);
    }
    log.info("******** END ********");
    isWorking = 0;
  });
};
