const async = require("async");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const moment = require("moment");

const {
  createWorks,
  getJit,
  getJitTest,
  getStockINFO,
  saveToMontaj,
  updateJit,
  getJitIskarta,
  saveToMontajOzelRenk,
} = require("../services/works");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

module.exports = () => {
  let isWorking = 0;

  cron.schedule("* * * * *", async () => {
    try {
      if (isWorking) {
        log.info("işlem devam ettiği için yeni işlem başlatılmadı!");
        return;
      } else {
        isWorking = 1;
      }

      log.info("******** START ********");

      log.info("jit siparişleri bulunuyor...");

      const jitIskarta = await getJitIskarta().catch((err) => {
        log.info("jit Iskarta  alınırken hata ile karşılaşıldı!");
        throw err;
      });

      const jitSiparislerTest = await getJitTest().catch((err) => {
        log.info("jit siparişleri alınırken hata ile karşılaşıldı!");
        throw err;
      });

      log.info(`${jitIskarta.length} adet JIT siparişi bulundu.`);

      await async.mapSeries(jitIskarta, async function (jitSiparis) {
        log.info(`ID=${jitSiparis.id} için işemri oluşturuluyor...`);
        let data = await createWorks(jitSiparis.productCode).catch((err) => {
          log.info(
            `JIT ISKARTA ID=${jitSiparis.id} için işemri oluşturulurken hata ile karşılaşıldı!`
          );
          throw err;
        });

        log.info(`JIT ISKARTA ID=${jitSiparis.id} için işemri oluşturuldu.`);

        if (!data[0] || data.length === 0) {
          throw `JIT ISKARTA EES'de stok numarası ile ilişkili işemri oluşturulamadı! STOK NO: ${jitSiparis.productCode}`;
        }

        if (jitSiparis.productCode != data[0]["MAMUL STOKNO"]) {
          throw `JIT ISKARTA Siparişin ürün kodu (${jitSiparis.productCode}) ile işemri stok numarası (${data[0]["MAMUL STOKNO"]}) uyuşmamaktadır! İŞEMRİ: ${data[0]["ISEMRI NO"]}`;
        }

        log.info(
          `EES'den (${jitSiparis.productCode}) için stok kart bilgisi alınıyor...`
        );
        const stockInfo = await getStockINFO(jitSiparis.productCode).catch(
          (err) => {
            log.info(
              `EES'den (${jitSiparis.productCode}) için stok kart bilgisi alınırken hata ile karşılaşıldı!`
            );
            throw err;
          }
        );
        log.info(
          `EES'den (${jitSiparis.productCode}) için stok kart bilgisi alındı.`
        );

        const tamponType = stockInfo[0].MLZ_ADI_2.split(" ");
        const ARAC_SIRA_NO = jitSiparis.vehicleSequenceNumber;
        const ISEMRI_NO = data[0]["ISEMRI NO"];
        const dora = jitSiparis.dora;
        const HAT_ST = jitSiparis.banko_transfer == 99 ? 98 : 0;

        log.info(`JIT ISKARTA montaj bankosuna kayıt işlemi başlatılıyor...`);
        await saveToMontaj(
          ARAC_SIRA_NO.toString(),
          ISEMRI_NO,
          dora,
          stockInfo[0].STOKNO,
          stockInfo[0].MLZ_ADI,
          tamponType[0],
          tamponType[1],
          tamponType[2],
          data,
          HAT_ST
        ).catch((err) => {
          log.error(
            `JIT ISKARTA montaj bankosuna kayıt işlemi sırasında hata ile karşılaşıldı!`
          );
          throw err;
        });
        log.info(`JIT ISKARTA montaj bankosuna kayıt işlemi yapıldı.`);

        log.info(`JIT ISKARTA iletildi olarak işaretleniyor...`);
        await updateJit(jitSiparis.id, ISEMRI_NO).catch((err) => {
          log.info(
            `sipariş iletildi olarak işaretlenirken hata ile karşılaşıldı!`
          );
          throw err;
        });
        log.info(`JIT ISKARTA  iletildi olarak işaretlendi.`);
      });

      log.info(`${jitSiparislerTest.length} adet JIT siparişi bulundu.`);

      if (jitSiparislerTest.length < 6) {
        throw `Yeterli kayıt yok`;
      }

      await async.mapSeries(jitSiparislerTest, async function (jitSiparis) {
        log.info(`ARAÇ SIRA NO = ${jitSiparis.vehicleSequenceNumber}`);
      });

      await async
        .mapSeries(jitSiparislerTest, async function (jitSiparis) {
          log.info(`ID=${jitSiparis.id} için işemri oluşturuluyor...`);
          if (jitSiparis.productCode == "00000000000E") {
            console.log(jitSiparis);
            const ARAC_SIRA_NO = jitSiparis.vehicleSequenceNumber;
            const dora = jitSiparis.dora;
            const HAT_ST = jitSiparis.banko_transfer == 99 ? 98 : 0;
            const ISEMRI_NO = moment().format("DDHHmm-ss");

            await saveToMontajOzelRenk(
              ARAC_SIRA_NO,
              moment().format("DDHHmm-ss"),
              dora,
              "00000000000E",
              "ÖZEL RENK ARAÇ",
              HAT_ST
            );

            log.info(
              `${ARAC_SIRA_NO.toString()} Özel Araç montaj bankosuna kayıt işlemi yapıldı.`
            );

            log.info(
              `${ARAC_SIRA_NO.toString()} Özel Araç sipariş iletildi olarak işaretleniyor...`
            );
            await updateJit(jitSiparis.id, ISEMRI_NO).catch((err) => {
              log.info(
                `${ARAC_SIRA_NO.toString()} Özel Araç sipariş iletildi olarak işaretlenirken hata ile karşılaşıldı!`
              );
              throw err;
            });
            log.info(
              `${ARAC_SIRA_NO.toString()} Özel Araç sipariş iletildi olarak işaretlendi.`
            );
          } else {
            let data = await createWorks(jitSiparis.productCode).catch(
              (err) => {
                log.info(
                  `ID=${jitSiparis.id} için işemri oluşturulurken hata ile karşılaşıldı!`
                );
                throw err;
              }
            );

            log.info(`ID=${jitSiparis.id} için işemri oluşturuldu.`);

            if (!data[0] || data.length === 0) {
              throw `EES'de stok numarası ile ilişkili işemri oluşturulamadı! STOK NO: ${jitSiparis.productCode}`;
            }

            if (jitSiparis.productCode != data[0]["MAMUL STOKNO"]) {
              throw `Siparişin ürün kodu (${jitSiparis.productCode}) ile işemri stok numarası (${data[0]["MAMUL STOKNO"]}) uyuşmamaktadır! İŞEMRİ: ${data[0]["ISEMRI NO"]}`;
            }

            log.info(
              `EES'den (${jitSiparis.productCode}) için stok kart bilgisi alınıyor...`
            );
            const stockInfo = await getStockINFO(jitSiparis.productCode).catch(
              (err) => {
                log.info(
                  `EES'den (${jitSiparis.productCode}) için stok kart bilgisi alınırken hata ile karşılaşıldı!`
                );
                throw err;
              }
            );
            log.info(
              `EES'den (${jitSiparis.productCode}) için stok kart bilgisi alındı.`
            );
            const manuelStoklar = [];

            const tamponType = stockInfo[0].MLZ_ADI_2.split(" ");
            const ARAC_SIRA_NO = jitSiparis.vehicleSequenceNumber;
            const ISEMRI_NO = data[0]["ISEMRI NO"];
            const dora = jitSiparis.dora;
            const HAT_ST =
              jitSiparis.banko_transfer == 99
                ? 98
                : manuelStoklar.includes(jitSiparis.productCode)
                ? 4
                : 0;

            log.info(
              `${ARAC_SIRA_NO.toString()} montaj bankosuna kayıt işlemi başlatılıyor...`
            );
            await saveToMontaj(
              ARAC_SIRA_NO.toString(),
              ISEMRI_NO,
              dora,
              stockInfo[0].STOKNO,
              stockInfo[0].MLZ_ADI,
              tamponType[0],
              tamponType[1],
              tamponType[2],
              data,
              HAT_ST
            ).catch((err) => {
              log.error(
                `${ARAC_SIRA_NO.toString()} montaj bankosuna kayıt işlemi sırasında hata ile karşılaşıldı!`
              );
              throw err;
            });
            log.info(
              `${ARAC_SIRA_NO.toString()} montaj bankosuna kayıt işlemi yapıldı.`
            );

            log.info(
              `${ARAC_SIRA_NO.toString()} sipariş iletildi olarak işaretleniyor...`
            );
            await updateJit(jitSiparis.id, ISEMRI_NO).catch((err) => {
              log.info(
                `${ARAC_SIRA_NO.toString()} sipariş iletildi olarak işaretlenirken hata ile karşılaşıldı!`
              );
              throw err;
            });
            log.info(
              `${ARAC_SIRA_NO.toString()} sipariş iletildi olarak işaretlendi.`
            );
          }
        })
        .catch((err) => {
          log.error("aktarım işlemi sırasında hata ile karşılaşıldı!");
          throw err;
        });

      log.info("montaj bankosu transfer işlemi tamamlandı.");
    } catch (err) {
      log.error(err);
    } finally {
      isWorking = 0;
      log.info("******** END ********");
    }
  });
};
