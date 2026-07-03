const async = require("async");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const moment = require("moment");

const {
  createWorks_canias,
  getJit,
  getJitTest_canias,
  getStockINFO_canias,
  saveToMontaj_canias,
  updateJit_canias,
  getJitIskarta_canias,
  saveToMontajOzelRenk_canias,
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

      const jitIskarta_canias = await getJitIskarta_canias().catch((err) => {
        log.info("jit Iskarta Canias  alınırken hata ile karşılaşıldı!");
        throw err;
      });

      const jitSiparislerTest_canias = await getJitTest_canias().catch((err) => {
        log.info("jit siparişleri canias alınırken hata ile karşılaşıldı!");
        throw err;
      });

      log.info(`${jitIskarta_canias.length} adet JIT siparişi bulundu (CANIAS).`);

      await async.mapSeries(jitIskarta_canias, async function (jitSiparis_canias) {
        log.info(`ID=${jitSiparis_canias.id} için işemri oluşturuluyor...`);
        let data = await createWorks_canias(jitSiparis_canias.material).catch((err) => {
          log.info(
            `JIT ISKARTA_canias ID=${jitSiparis_canias.id} için işemri oluşturulurken hata ile karşılaşıldı!`
          );
          throw err;
        });
        data[0]["MAMUL STOKNO"] = data[0]["MAMUL STOKNO"].replace(/\s+/g, ''); // bilgehan canias
        log.info(`JIT ISKARTA_canias ID=${jitSiparis_canias.id} için işemri oluşturuldu.`);

        if (!data[0] || data.length === 0) {
          throw `JIT ISKARTA_canias CANIAS'de stok numarası ile ilişkili işemri oluşturulamadı! STOK NO: ${jitSiparis_canias.productCode}`;
        }

        if (jitSiparis_canias.productCode != data[0]["MAMUL STOKNO"]) {
          throw `JIT ISKARTA_canias Siparişin ürün kodu (${jitSiparis_canias.productCode}) ile işemri stok numarası (${data[0]["MAMUL STOKNO"]}) uyuşmamaktadır! İŞEMRİ: ${data[0]["ISEMRI NO"]}`;
        }

        log.info(
          `CANIAS'dan (${jitSiparis_canias.productCode}) için stok kart bilgisi alınıyor...`
        );
        const stockInfo = await getStockINFO_canias(jitSiparis_canias.productCode).catch(
          (err) => {
            log.info(
              `CANIAS'dan (${jitSiparis_canias.productCode}) için stok kart bilgisi alınırken hata ile karşılaşıldı!`
            );
            throw err;
          }
        );
        log.info(
          `CANIAS'dan (${jitSiparis_canias.productCode}) için stok kart bilgisi alındı.`
        );

        const tamponType = stockInfo[0].MLZ_ADI_2.split(" ");
        const ARAC_SIRA_NO = jitSiparis_canias.vehicleSequenceNumber;
        const ISEMRI_NO = data[0]["ISEMRI NO"];
        const dora = jitSiparis_canias.dora;
        const HAT_ST = jitSiparis_canias.banko_transfer == 99 ? 98 : 0;

        log.info(`JIT ISKARTA_canias montaj bankosuna kayıt işlemi başlatılıyor...`);
        await saveToMontaj_canias(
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
            `JIT ISKARTA_canias montaj bankosuna kayıt işlemi sırasında hata ile karşılaşıldı!`
          );
          throw err;
        });
        log.info(`JIT ISKARTA_canias montaj bankosuna kayıt işlemi yapıldı.`);

        log.info(`JIT ISKARTA_canias iletildi olarak işaretleniyor...`);
        await updateJit(jitSiparis_canias.id, ISEMRI_NO).catch((err) => {
          log.info(
            `sipariş iletildi olarak işaretlenirken hata ile karşılaşıldı!`
          );
          throw err;
        });
        log.info(`JIT ISKARTA_canias  iletildi olarak işaretlendi.`);
      });

      log.info(`${jitSiparislerTest_canias.length} adet JIT siparişi bulundu. (CANIAS STANDARD AKTARIM)`);

      if (jitSiparislerTest_canias.length < 6) {
        throw `Yeterli kayıt yok`;
      }

            await async.mapSeries(jitSiparislerTest_canias, async function (jitSiparis_canias) {
        log.info(`ARAÇ SIRA NO = ${jitSiparis_canias.vehicleSequenceNumber}`);
      });

      await async
        .mapSeries(jitSiparislerTest_canias, async function (jitSiparis_canias) {
          log.info(`ID=${jitSiparis_canias.id} için işemri oluşturuluyor...`);
          if (jitSiparis_canias.productCode == "00000000000E") {
            console.log(jitSiparis_canias);
            const ARAC_SIRA_NO = jitSiparis_canias.vehicleSequenceNumber;
            const dora = jitSiparis_canias.dora;
            const HAT_ST = jitSiparis_canias.banko_transfer == 99 ? 98 : 0;
            const ISEMRI_NO = moment().format("DDHHmm-ss");

            await saveToMontajOzelRenk_canias(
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
            await updateJit_canias(jitSiparis_canias.id, ISEMRI_NO).catch((err) => {
              log.info(
                `${ARAC_SIRA_NO.toString()} Özel Araç sipariş iletildi olarak işaretlenirken hata ile karşılaşıldı!`
              );
              throw err;
            });
            log.info(
              `${ARAC_SIRA_NO.toString()} Özel Araç sipariş iletildi olarak işaretlendi.`
            );
          } else {
            let data = await createWorks_canias(jitSiparis_canias.material).catch(
              (err) => {
                log.info(
                  `ID=${jitSiparis_canias.id} için işemri oluşturulurken hata ile karşılaşıldı!`
                );
                throw err;
              }
            );
            data[0]["MAMUL STOKNO"] = data[0]["MAMUL STOKNO"].replace(/\s+/g, ''); // bilgehan canias
            log.info(`ID=${jitSiparis_canias.id} için işemri oluşturuldu.`);

            if (!data[0] || data.length === 0) {
              throw `CANIAS'da stok numarası ile ilişkili işemri oluşturulamadı! STOK NO: ${jitSiparis_canias.productCode}`;
            }

            if (jitSiparis_canias.productCode != data[0]["MAMUL STOKNO"]) {
              throw `Siparişin ürün kodu (${jitSiparis_canias.productCode}) ile işemri stok numarası (${data[0]["MAMUL STOKNO"]}) uyuşmamaktadır! İŞEMRİ: ${data[0]["ISEMRI NO"]}`;
            }

            log.info(
              `CANIAS'dan (${jitSiparis_canias.productCode}) için stok kart bilgisi alınıyor...`
            );
            const stockInfo = await getStockINFO_canias(jitSiparis_canias.productCode).catch(
              (err) => {
                log.info(
                  `CANIAS'dan (${jitSiparis_canias.productCode}) için stok kart bilgisi alınırken hata ile karşılaşıldı!`
                );
                throw err;
              }
            );
            log.info(
              `CANIAS'dan (${jitSiparis_canias.productCode}) için stok kart bilgisi alındı.`
            );
            const manuelStoklar = [];

            const tamponType = stockInfo[0].MLZ_ADI_2.split(" ");
            const ARAC_SIRA_NO = jitSiparis_canias.vehicleSequenceNumber;
            const ISEMRI_NO = data[0]["ISEMRI NO"];
            const dora = jitSiparis_canias.dora;
            const HAT_ST =
              jitSiparis_canias.banko_transfer == 99
                ? 98
                : manuelStoklar.includes(jitSiparis_canias.productCode)
                  ? 4
                  : 0;

            log.info(
              `${ARAC_SIRA_NO.toString()} montaj bankosuna kayıt işlemi başlatılıyor...`
            );
            await saveToMontaj_canias(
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
            await updateJit_canias(jitSiparis_canias.id, ISEMRI_NO).catch((err) => {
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
