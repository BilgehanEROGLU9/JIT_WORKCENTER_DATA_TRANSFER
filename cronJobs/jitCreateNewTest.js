const async = require("async");
const cron = require("node-cron");
const logger = require("simple-node-logger");
const path = require("path");
const {  getConnectorJITv2,saveToJITv2,saveToJITv3, saveToJITv3_canias, updateConnectorV2,getJITOrder,getJITOrderDetail,updateOrder,updateOrderDetail } = require("../services/works");

const currentFileName = path.basename(__filename, ".js");

const log = logger.createSimpleLogger({
  logFilePath: "./logs/" + currentFileName + ".log",
  timestampFormat: "DD.MM.YYYY HH:mm:ss.SSS",
});

let isWorking = 0;

module.exports = () => {
    
  
    cron.schedule("*/5 * * * *", async () => {

        if (isWorking) {
            return "işlem devam ettiği için yeni işlem başlatılmadı!";
          } else {
            isWorking = 1;
          }
      
          log.info("******** START ********");

          try {
            log.info(`JIT CONNECTOR veriler alınıyor...`);
            const jitOrders = await getJITOrder().catch((err) => {
              log.info(
                `JIT CONNECTOR veriler alınırken hata ile karşılaşıldı!`
              );
              throw err;
            });

            log.info(`JIT CONNECTOR  ${jitOrders.length} adet kayıt alındı.`);

               

            await async
            .mapSeries(jitOrders, async function (jitSiparis) {
              try{

          
              console.log(jitSiparis);

     
              // bilgehan canias başlangıç
              await saveToJITv3_canias(jitSiparis.ID,jitSiparis.SEQNUM,0,jitSiparis.PNCODE,jitSiparis.PNDESC,jitSiparis.CISNUM,0,jitSiparis.TIMESTAMP,jitSiparis.MES2SUP_ID,jitSiparis.DORA,jitSiparis.EXTCOD,jitSiparis.CHANUM).catch((err) => {
                log.info(
                  `ID=${jitSiparis.ID} için Connector oluşturulurken hata ile karşılaşıldı!`
                );
                // throw err;
              });
              // bilgehan canias bitiş 

              await updateOrderDetail(jitSiparis.ID,jitSiparis.SEQNUM,jitSiparis.CISNUM,jitSiparis.CHANUM,jitSiparis.PNCODE,jitSiparis.PNDESC)

                  

              } catch(e){
                
                throw e;
              }

            });




              // log.info(`ID=${jitSiparis.ID} için Connector DB oluşturuldu.`);

              // let update = await updateConnectorV2(jitSiparis.CISID).catch((err) => {
              //   log.info(
              //     `ID=${jitSiparis.ID} için connector update hata ile karşılaşıldı!`
              //   );
              //   throw err;
              // });

              // log.info(`ID=${jitSiparis.ID} için conncetor UPDATE edildi.`);

              



    


        } catch (err) {

          console.log("JIT KAYIT HATA", err);

          // await updateOrder(jitOrder.MES2SUP_ID,4)


         log.error("JIT KAYIT HATA",err)

          }
      
          log.info("******** END ********");
          isWorking = 0;
        });
}