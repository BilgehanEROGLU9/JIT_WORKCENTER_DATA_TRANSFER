const async = require("async");
const db = require("../models");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");

const currentFileName = path.basename(__filename, ".js");


const {
getVwSpoilerKapamaUretim,setVwSpoilerKapamaTransfer,getWorksByStation_canias,insertVwBarkod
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

    log.info("******** START vwSpoilerKapama ********");

    const works  = await getWorksByStation_canias('MNT-APT-035').catch((err) => {
      log.info(
        `vwSpoilerKapama İş Emri verileri alınırken hata ile karşılaşıldı!`
      );
      throw err;
    });;

    // console.log(works);


      log.info(`vwSpoilerKapama makinesinden veriler alınıyor...`);
      const products = await getVwSpoilerKapamaUretim().catch((err) => {
        log.info(
          `vwSpoilerKapama makinesinden veriler alınırken hata ile karşılaşıldı!`
        );
        throw err;
      });

      log.info(`vwSpoilerKapama makinesinden ${products.length} adet kayıt alındı.`);
      // await db.vwSpoiler.sync({ force: true });

     

      await async.mapSeries(products, async (item) => {
        log.info(`${item.ID}vwSpoilerKapama üretim verileri kaynak tablosuna yazılıyor...`);
        if(item.PARCA_TIP.trim() =="SPEST" || item.PARCA_TIP.trim() =="RSPEST"){

          const ESTETIK_BARKOD = (item.ESTETIK_BARKOD) ? item.ESTETIK_BARKOD.trim() : "";
          const DESTEK_BARKOD = (item.DESTEK_BARKOD) ? item.DESTEK_BARKOD.trim() : "";
          const KABLO_BARKOD = (item.KABLO_BARKOD) ? item.KABLO_BARKOD.trim() : "";
          const LAMBA_BARKOD = (item.LAMBA_BARKOD) ? item.LAMBA_BARKOD.trim() : "";

          const barkod = ESTETIK_BARKOD + '|' + DESTEK_BARKOD + '|' + KABLO_BARKOD + '|' + LAMBA_BARKOD  ;

          const work = works.filter(
            (x) => x.MLZ_ADI_2 && x.MLZ_ADI_2.toUpperCase().includes(item.PARCA_RENK.trim().slice(1,4))
          )[0];

        
        await db.vwSpoiler
          .create({
            ISTASYON_4_ID: item.ID,
            PARCA_TIP: item.PARCA_TIP.trim(),
            PARCA_RENK: item.PARCA_RENK.trim(),
            BARKOD: barkod,
            ESTETIK_BARKOD: ESTETIK_BARKOD, 
            DESTEK_BARKOD: DESTEK_BARKOD, 
            status: 1,
            workCode : work.RECEIPTNO,
            stockCode : work.STOCKNO, 
            DB_ID:item.ID
          })
          .catch((err) => {
            log.info(
              `vwSpoilerKapama üretim verileri kaynak tablosuna yazılırken hata ile karşılaşıldı!`
            );
            throw err;
          });
        
          log.info(`vwSpoilerKapama üretim  aktarıldı olarak işaretleniyor...`);
          await setVwSpoilerKapamaTransfer(item.ID,1).catch((err) => {
            log.info(
              `aktarıldı olarak işaretleme sırasında hata ile karşılaşıldı!`
            );
            throw err;
          });
          log.info(`vwSpoilerKapama üretim  aktarıldı olarak işaretlendi.`);

          const temp = {
            TEZGAH: 'MNT-APT-035',
            ISEMRI_NO: work.RECEIPTNO,
            TARIH_SAAT: item.IS_BITIS_ZAMANI,
            STOKNO: work.STOCKNO || "",
            prevBarkod: barkod || "",
            nextBarkod : "",
          }

         // await insertVwBarkod(temp);
  
        }  else if(item.PARCA_TIP.trim() =="SLFNEST"){

          await db.vwSpoiler
            .create({
              ISTASYON_4_ID: item.ID,
              PARCA_TIP: item.PARCA_TIP.trim(),
              PARCA_RENK: 0,
              BARKOD: item.ESTETIK_BARKOD.trim() + '|' + item.DESTEK_BARKOD.trim() ,
              ESTETIK_BARKOD: item.ESTETIK_BARKOD.trim(), 
              DESTEK_BARKOD: item.DESTEK_BARKOD.trim(), 
              status: 1,
              DB_ID:item.ID
            })
            .catch((err) => {
              log.info(
                `vwSpoilerKapama üretim verileri kaynak tablosuna yazılırken hata ile karşılaşıldı!`
              );
              throw err;
            });
            log.info(`vwSpoilerKapama üretim  aktarıldı olarak işaretleniyor...`);
            await setVwSpoilerKapamaTransfer(item.ID,1).catch((err) => {
              log.info(
                `aktarıldı olarak işaretleme sırasında hata ile karşılaşıldı!`
              );
              throw err;
            });
            log.info(`vwSpoilerKapama üretim  aktarıldı olarak işaretlendi.`);
    
        } else if(item.PARCA_TIP.trim() =="SGFNEST"){

            await db.vwSpoiler
              .create({
                ISTASYON_4_ID: item.ID,
                PARCA_TIP: item.PARCA_TIP.trim(),
                PARCA_RENK: 0,
                BARKOD: item.ESTETIK_BARKOD.trim() + '|' + item.DESTEK_BARKOD.trim() ,
                ESTETIK_BARKOD: item.ESTETIK_BARKOD.trim(), 
                DESTEK_BARKOD: item.DESTEK_BARKOD.trim(), 
                status: 1,
                DB_ID:item.ID
              })
              .catch((err) => {
                log.info(
                  `vwSpoilerKapama üretim verileri kaynak tablosuna yazılırken hata ile karşılaşıldı!`
                );
                throw err;
              });
              log.info(`vwSpoilerKapama üretim  aktarıldı olarak işaretleniyor...`);
              await setVwSpoilerKapamaTransfer(item.ID,1).catch((err) => {
                log.info(
                  `aktarıldı olarak işaretleme sırasında hata ile karşılaşıldı!`
                );
                throw err;
              });
              log.info(`vwSpoilerKapama üretim  aktarıldı olarak işaretlendi.`);
      
        }

        log.info(`vwSpoilerKapama üretim verileri kaynak tablosuna yazıldı.`);


      });
    } catch (err) {
      log.error(err);
      isWorking = 0;

    }

    log.info("******** END ********");
    isWorking = 0;
  });
};
