module.exports = (sequelize, DataTypes) => {
    const vwSpoiler = sequelize.define(
      'vwSpoiler',
      {
        id: {
          type: DataTypes.INTEGER,
          autoIncrement: true,
          primaryKey: true,
        },
        ISTASYON_4_ID: DataTypes.INTEGER,
        PARCA_TIP: DataTypes.TEXT('tiny'),
        PARCA_RENK: DataTypes.TEXT('tiny'),
        BARKOD: DataTypes.TEXT('tiny'),
        ESTETIK_BARKOD: DataTypes.TEXT('tiny'), 
        DESTEK_BARKOD: DataTypes.TEXT('tiny'), 
        workCode: DataTypes.TEXT('tiny'), 
        stockCode: DataTypes.TEXT('tiny'),
        status: DataTypes.INTEGER,
        sTime: DataTypes.DATE
      },
      {}
    );

  
    return vwSpoiler;
  };
  