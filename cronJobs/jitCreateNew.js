const async = require("async");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const { getConnectorJIT,updateConnector,saveToJIT,saveToTemp,getJitType, getConnectorJITv2,saveToJITv2, updateConnectorV2 } = require("../services/works");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

let isWorking = 0;

module.exports = () => {
    
  
    cron.schedule("* * * * *", async () => {

        if (isWorking) {
            return "işlem devam ettiği için yeni işlem başlatılmadı!";
          } else {
            isWorking = 1;
          }
      
          log.info("******** START ********");

          try {
            log.info(`JIT CONNECTOR veriler alınıyor...`);
            const items = await getConnectorJITv2().catch((err) => {
              log.info(
                `JIT CONNECTOR veriler alınırken hata ile karşılaşıldı!`
              );
              throw err;
            });

            log.info(`JIT CONNECTOR  ${items.length} adet kayıt alındı.`);


            await async
            .mapSeries(items, async function (jitSiparis) {
              log.info(`ID=${jitSiparis.ID} için Connector DB oluşturuluyor...`);



              try{

                if(jitSiparis.PNCODE == null){

                  await saveToJITv2(jitSiparis.ID,jitSiparis.SEQNUM,jitSiparis.CURSTA,'00000000000E',jitSiparis.PNDESC,jitSiparis.CISNUM,jitSiparis.SUPCOD,jitSiparis.TIMESTAMP,jitSiparis.MES2SUP_ID,jitSiparis.DORA,jitSiparis.EXTCOD).catch((err) => {
                    log.info(
                      `ID=${jitSiparis.ID} için Connector oluşturulurken hata ile karşılaşıldı!`
                    );
                    throw err;
                  });

                } else {

                  await saveToJITv2(jitSiparis.ID,jitSiparis.SEQNUM,jitSiparis.CURSTA,jitSiparis.PNCODE,jitSiparis.PNDESC,jitSiparis.CISNUM,jitSiparis.SUPCOD,jitSiparis.TIMESTAMP,jitSiparis.MES2SUP_ID,jitSiparis.DORA,jitSiparis.EXTCOD).catch((err) => {
                    log.info(
                      `ID=${jitSiparis.ID} için Connector oluşturulurken hata ile karşılaşıldı!`
                    );
                    throw err;
                  });

                }

            
              


            } catch(err){

              console.log(err)
          
              if(err.includes('kayitli')){

                log.info("******************************KAYITLI ARAÇ**********************************" , jitSiparis.ID)
  
                let update = await updateConnectorV2(jitSiparis.CISID).catch((err) => {
                  log.info(
                    `ID=${jitSiparis.ID} için connector update hata ile karşılaşıldı!`
                  );
                  throw err;
                });
  
              }  else {
                throw err;

              }
            }



              log.info(`ID=${jitSiparis.ID} için Connector DB oluşturuldu.`);

              let update = await updateConnectorV2(jitSiparis.CISID).catch((err) => {
                log.info(
                  `ID=${jitSiparis.ID} için connector update hata ile karşılaşıldı!`
                );
                throw err;
              });

              log.info(`ID=${jitSiparis.ID} için conncetor UPDATE edildi.`);

              


            });
    


        } catch (err) {

         log.error(err)

          }
      
          log.info("******** END ********");
          isWorking = 0;
        });
}