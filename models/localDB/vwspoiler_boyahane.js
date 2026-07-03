

module.exports = (sequelize, DataTypes) => {
    const vwspoiler_boyahane = sequelize.define(
      'vwspoiler_boyahane',
      {
        id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
          }, 
          modelType: DataTypes.TEXT('tiny'), 
          colorCode: DataTypes.TEXT('tiny'), 
          paintB: DataTypes.TEXT('tiny'), 
          stockCode: DataTypes.TEXT('tiny'), 
          worksCode: DataTypes.TEXT('tiny'), 
          status: DataTypes.INTEGER, 
          pTime: DataTypes.DATE, 
          createdAt: DataTypes.DATE, 
          updatedAt: DataTypes.DATE
      },
      {}
    );

  
    return vwspoiler_boyahane;
  };
    
    