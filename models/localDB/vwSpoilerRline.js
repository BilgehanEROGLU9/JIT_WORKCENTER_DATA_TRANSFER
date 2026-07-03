module.exports = (sequelize, DataTypes) => {
    const vwSpoilerRline = sequelize.define(
      'vwSpoilerRline',
      {
        id: {
          type: DataTypes.INTEGER,
          autoIncrement: true,
          primaryKey: true,
        },
        DB_ID: DataTypes.INTEGER,
        GOVDE_BARKOD: DataTypes.TEXT('tiny'),
        GOVDE_RENK: DataTypes.TEXT('tiny'),
        GOVDE_TIP: DataTypes.TEXT('tiny'),
        BIYIK_BARKOD: DataTypes.TEXT('tiny'), 
        BIYIK_RENK: DataTypes.TEXT('tiny'), 
        BIYIK_TIP: DataTypes.TEXT('tiny'), 
        FIKSTUR_ADI: DataTypes.TEXT('tiny'), 
        BIYIK_PLASMA_DURUM: DataTypes.INTEGER,
        GOVDE_PLASMA_DURUM: DataTypes.INTEGER,
        GOVDE_DOKUM_DURUM: DataTypes.INTEGER,
        GOVDE_BOSTIK_DURUM: DataTypes.INTEGER,
        KAPAMA_DURUM: DataTypes.INTEGER,
        KURLENME_DURUM: DataTypes.INTEGER,
        KURLENME_SURESI: DataTypes.TEXT('tiny'), 
        HATTA_GIRIS_ZAMANI: DataTypes.TEXT('tiny'), 
        HATTAN_CIKIS_ZAMANI: DataTypes.TEXT('tiny'), 
        status: DataTypes.INTEGER,
        sTime: DataTypes.DATE
      },
      {}
    );

  
    return vwSpoilerRline;
  };
    
    